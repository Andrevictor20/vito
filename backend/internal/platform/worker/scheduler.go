package worker

import (
	"context"
	"errors"
	"hash/fnv"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

const defaultMaxConcurrency = 2

// JobSpec descreve uma tarefa periódica gerenciada pelo Scheduler central.
type JobSpec struct {
	Name           string
	Interval       time.Duration
	RunImmediately bool
	Fn             func(ctx context.Context)
}

// Scheduler centraliza workers periódicos sob um único context raiz, com jitter
// determinístico (±10%) e semáforo global de concorrência para poupar CPU/RAM no Pi.
type Scheduler struct {
	mu             sync.Mutex
	jobs           []JobSpec
	running        bool
	cancel         context.CancelFunc
	wg             sync.WaitGroup
	sem            chan struct{}
	maxConcurrency int
}

// ResolveMaxConcurrency lê WORKER_MAX_CONCURRENCY do ambiente (default 2 para Raspberry Pi).
func ResolveMaxConcurrency() int {
	raw := strings.TrimSpace(os.Getenv("WORKER_MAX_CONCURRENCY"))
	if raw == "" {
		return defaultMaxConcurrency
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n < 1 {
		return defaultMaxConcurrency
	}
	if n > 32 {
		return 32
	}
	return n
}

// NewScheduler cria um scheduler central com limite global de execuções simultâneas.
func NewScheduler(maxConcurrency int) *Scheduler {
	if maxConcurrency < 1 {
		maxConcurrency = ResolveMaxConcurrency()
	}
	return &Scheduler{
		maxConcurrency: maxConcurrency,
		sem:            make(chan struct{}, maxConcurrency),
	}
}

// Register registra um job periódico antes do Start.
func (s *Scheduler) Register(spec JobSpec) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if spec.Interval <= 0 {
		spec.Interval = time.Minute
	}
	if spec.Fn == nil {
		return
	}
	s.jobs = append(s.jobs, spec)
}

// deterministicJitter aplica ±10% de variação estável baseada no nome do job
// para evitar thundering herd sem aleatoriedade em testes.
func deterministicJitter(name string, interval time.Duration) time.Duration {
	if interval <= 0 || name == "" {
		return interval
	}
	h := fnv.New32a()
	_, _ = h.Write([]byte(name))
	// Mapeia para [-10%, +10%]
	pct := (float64(h.Sum32()%21) - 10.0) / 100.0
	jittered := time.Duration(float64(interval) * (1.0 + pct))
	if jittered <= 0 {
		return interval
	}
	return jittered
}

// Start inicia todos os jobs registrados sob o mesmo context raiz.
func (s *Scheduler) Start(parentCtx context.Context) {
	s.mu.Lock()
	if s.running {
		s.mu.Unlock()
		return
	}
	if parentCtx == nil {
		parentCtx = context.Background()
	}
	ctx, cancel := context.WithCancel(parentCtx)
	s.cancel = cancel
	s.running = true
	jobs := make([]JobSpec, len(s.jobs))
	copy(jobs, s.jobs)
	s.mu.Unlock()

	for _, job := range jobs {
		s.wg.Add(1)
		go s.runJob(ctx, job)
	}
}

func (s *Scheduler) runJob(ctx context.Context, job JobSpec) {
	defer s.wg.Done()

	execOnce := func() {
		select {
		case s.sem <- struct{}{}:
			defer func() { <-s.sem }()
			job.Fn(ctx)
		case <-ctx.Done():
		}
	}

	if job.RunImmediately {
		execOnce()
	}

	ticker := time.NewTicker(deterministicJitter(job.Name, job.Interval))
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			execOnce()
		}
	}
}

// Stop cancela o context raiz e aguarda encerramento limpo dentro de timeout.
func (s *Scheduler) Stop(timeout time.Duration) error {
	s.mu.Lock()
	if !s.running {
		s.mu.Unlock()
		return nil
	}
	s.running = false
	cancel := s.cancel
	s.cancel = nil
	s.mu.Unlock()

	if cancel != nil {
		cancel()
	}

	done := make(chan struct{})
	go func() {
		s.wg.Wait()
		close(done)
	}()

	if timeout <= 0 {
		timeout = 5 * time.Second
	}
	select {
	case <-done:
		return nil
	case <-time.After(timeout):
		return errors.New("scheduler stop timeout exceeded")
	}
}
