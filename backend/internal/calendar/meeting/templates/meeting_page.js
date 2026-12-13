    const isOneOnOne = "{{.Mode}}" === "one_on_one";
    let isConfirmed = "{{.Status}}" === "confirmed";
    let selectedSlots = new Set();
    const meetingId = "{{.ID}}";

    let myParticipantId = '';
    try {
      myParticipantId = localStorage.getItem('vito_part_id_' + meetingId) || '';
      const savedVoter = localStorage.getItem('vito_voter_' + meetingId);
      if (savedVoter) {
        showVotedBanner(savedVoter);
      }
    } catch (e) {}

    function showVotedBanner(name) {
      const cachedBanner = document.getElementById('votedCachedBanner');
      if (cachedBanner) {
        cachedBanner.style.display = 'block';
        cachedBanner.innerHTML = '<div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">' +
          '<span>✓ Seu voto está registrado como <strong>' + name + '</strong>.</span>' +
          '<button type="button" class="btn-change-vote" onclick="enableVoteEditing()">✏️ Alterar meu voto</button>' +
          '</div>';
      }
      const nameInput = document.getElementById('pName');
      if (nameInput && !nameInput.value) {
        nameInput.value = name;
      }
    }

    function enableVoteEditing() {
      const btn = document.getElementById('btnSubmit');
      if (btn) {
        btn.innerText = 'Salvar Alteração do Voto';
        btn.disabled = false;
      }
      const formSec = document.getElementById('voterFormSection');
      if (formSec) {
        formSec.style.display = 'block';
      }
      const instr = document.getElementById('instructionLabel');
      if (instr) {
        instr.innerText = 'Toque nos horários para alterar suas opções:';
      }
      const slotListEl = document.getElementById('slotList');
      if (slotListEl) {
        slotListEl.scrollIntoView({ behavior: 'smooth' });
      }
    }

    function toggleSlot(id) {
      if (isConfirmed) return;
      if (isOneOnOne) {
        selectedSlots.clear();
        selectedSlots.add(id);
      } else {
        if (selectedSlots.has(id)) {
          selectedSlots.delete(id);
        } else {
          selectedSlots.add(id);
        }
      }
      updateUI();
    }

    function updateUI() {
      document.querySelectorAll('.slot-item').forEach(el => {
        const id = el.getAttribute('data-slot-id');
        if (selectedSlots.has(id)) {
          el.classList.add('selected');
        } else {
          el.classList.remove('selected');
        }
      });
    }

    async function refreshLivePoll() {
      try {
        const res = await fetch('/api/public/meet/' + meetingId);
        if (!res.ok) return;
        const details = await res.json();
        const totalParts = Array.isArray(details.participants) ? details.participants.length : 0;

        const partBadge = document.getElementById('participantsCountBadge');
        if (partBadge) {
          partBadge.innerText = '👥 ' + totalParts + ' participante(s)';
        }
        const sumCount = document.getElementById('summaryVoterCount');
        if (sumCount) {
          sumCount.innerText = totalParts;
        }

        if (details.status === 'confirmed' && !isConfirmed) {
          isConfirmed = true;
          const statusTag = document.getElementById('pollStatusTag');
          if (statusTag) {
            statusTag.className = 'poll-status-tag confirmed';
            statusTag.innerText = '✓ Confirmada';
          }
        }

        if (Array.isArray(details.slots)) {
          let maxVotes = 0;
          details.slots.forEach(s => {
            const vCount = s.votes_count || (Array.isArray(s.voter_names) ? s.voter_names.length : 0);
            if (vCount > maxVotes) maxVotes = vCount;
          });

          details.slots.forEach(s => {
            const vCount = s.votes_count || (Array.isArray(s.voter_names) ? s.voter_names.length : 0);
            const pct = totalParts > 0 ? Math.round((vCount * 100) / totalParts) : 0;

            const progEl = document.querySelector('[data-progress-fill="' + s.id + '"]');
            if (progEl) {
              progEl.style.width = pct + '%';
            }

            const numEl = document.querySelector('[data-count-num="' + s.id + '"]');
            if (numEl) numEl.innerText = vCount;

            const lblEl = document.querySelector('[data-count-label="' + s.id + '"]');
            if (lblEl) lblEl.innerText = vCount === 1 ? 'voto' : 'votos';

            const pctEl = document.querySelector('[data-percent-num="' + s.id + '"]');
            if (pctEl) pctEl.innerText = pct + '%';

            const votersRow = document.querySelector('[data-voters-for="' + s.id + '"]');
            const chipsList = document.querySelector('[data-chips-list="' + s.id + '"]');
            if (votersRow && chipsList) {
              const names = Array.isArray(s.voter_names) ? s.voter_names : [];
              if (names.length > 0) {
                votersRow.style.display = 'flex';
                chipsList.innerHTML = '';
                names.forEach(n => {
                  const chip = document.createElement('span');
                  chip.className = 'voter-chip';
                  chip.textContent = '👤 ' + n;
                  chipsList.appendChild(chip);
                });
              } else {
                votersRow.style.display = 'none';
              }
            }

            const slotEl = document.querySelector('[data-slot-id="' + s.id + '"]');
            if (slotEl) {
              if (maxVotes > 0 && vCount === maxVotes) {
                slotEl.classList.add('winner');
              } else {
                slotEl.classList.remove('winner');
              }
            }
          });
        }
      } catch (err) {}
    }

    setInterval(refreshLivePoll, 3500);

    async function submitVote() {
      const name = document.getElementById('pName').value.trim();
      const contact = document.getElementById('pContact').value.trim();
      const btn = document.getElementById('btnSubmit');

      if (!name) {
        alert('Por favor, informe seu nome.');
        return;
      }
      if (selectedSlots.size === 0) {
        alert('Selecione ao menos um horário.');
        return;
      }

      btn.disabled = true;
      btn.innerText = 'Registrando...';

      try {
        const payload = {
          participant_name: name,
          contact_info: contact,
          slot_ids: Array.from(selectedSlots)
        };
        if (myParticipantId) {
          payload.participant_id = myParticipantId;
        }

        const res = await fetch('/api/public/meet/' + meetingId + '/vote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error?.message || err.error || 'Falha ao processar voto.');
        }

        const resData = await res.json().catch(() => ({}));
        if (resData.participant_id) {
          myParticipantId = resData.participant_id;
          try {
            localStorage.setItem('vito_part_id_' + meetingId, myParticipantId);
          } catch (e) {}
        }
        try {
          localStorage.setItem('vito_voter_' + meetingId, name);
        } catch (e) {}

        await refreshLivePoll();

        const banner = document.getElementById('voteSuccessBanner');
        if (banner) {
          banner.style.display = 'block';
          if (isOneOnOne) {
            isConfirmed = true;
            banner.innerHTML = '✓ <strong>Reunião Confirmada!</strong> Seu horário foi agendado e o anfitrião já foi notificado.';
            const formSec = document.getElementById('voterFormSection');
            if (formSec) formSec.style.display = 'none';
          } else {
            const isUpdate = Boolean(resData.is_vote_update);
            banner.innerHTML = '✓ <strong>' + (isUpdate ? 'Voto alterado com sucesso, ' : 'Voto registrado com sucesso, ') + name + '!</strong> Placar atualizado em tempo real.';
            btn.innerText = 'Voto Salvo ✓';
            showVotedBanner(name);
          }
        }
      } catch (e) {
        alert(e.message);
        btn.disabled = false;
        btn.innerText = isOneOnOne ? 'Confirmar Reunião' : 'Registrar Meu Voto';
      }
    }
