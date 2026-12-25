package server

import (
	"net/http"
	"os"
	"runtime"
	"sort"

	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

type runtimeHealthSnapshot struct {
	GoGoroutines        int     `json:"go_goroutines"`
	HeapAllocMB         float64 `json:"heap_alloc_mb"`
	HeapSysMB           float64 `json:"heap_sys_mb"`
	GCPauseMSP95        float64 `json:"gc_pause_ms_p95"`
	SQLiteWALSizeMB     float64 `json:"sqlite_wal_size_mb"`
	SQLiteReadOpenConns int     `json:"sqlite_read_open_conns"`
	SQLiteWriteOpenConn int     `json:"sqlite_write_open_conns"`
}

func (s *Server) handleRuntimeHealth(w http.ResponseWriter, _ *http.Request) {
	var ms runtime.MemStats
	runtime.ReadMemStats(&ms)

	snap := runtimeHealthSnapshot{
		GoGoroutines: runtime.NumGoroutine(),
		HeapAllocMB:  float64(ms.HeapAlloc) / (1024 * 1024),
		HeapSysMB:    float64(ms.HeapSys) / (1024 * 1024),
		GCPauseMSP95: calcGCPauseP95MS(&ms),
	}

	if s.cfg.DBPath != "" && s.cfg.DBPath != ":memory:" {
		if info, err := os.Stat(s.cfg.DBPath + "-wal"); err == nil {
			snap.SQLiteWALSizeMB = float64(info.Size()) / (1024 * 1024)
		}
	}
	if s.cfg.ReadDB != nil {
		snap.SQLiteReadOpenConns = s.cfg.ReadDB.Stats().OpenConnections
	}
	if s.cfg.WriteDB != nil {
		snap.SQLiteWriteOpenConn = s.cfg.WriteDB.Stats().OpenConnections
	}

	httpx.WriteJSON(w, http.StatusOK, snap)
}

func calcGCPauseP95MS(ms *runtime.MemStats) float64 {
	n := int(ms.NumGC)
	if n == 0 {
		return 0
	}
	if n > len(ms.PauseNs) {
		n = len(ms.PauseNs)
	}
	pauses := make([]uint64, n)
	copy(pauses, ms.PauseNs[:n])
	sort.Slice(pauses, func(i, j int) bool { return pauses[i] < pauses[j] })
	idx := int(float64(n-1) * 0.95)
	return float64(pauses[idx]) / 1e6
}
