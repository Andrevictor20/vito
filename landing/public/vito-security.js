(function () {
  var MASCOT =
    '<svg class="mascot live follow" viewBox="0 0 500 500" shape-rendering="geometricPrecision" aria-hidden="true">' +
    '<g class="rig-body">' +
    '<path class="m-fill" d="M 53 372 C 41 360, 35 345, 35 329 A 36 43 0 0 1 71 286 A 30 25 0 0 1 101 311 A 18 17 0 0 1 83 328 C 78 342, 78 350, 88 354 A 40 45 0 0 0 53 372 Z" fill="var(--mascot-body)"/>' +
    '<path class="m-fill" d="M 447 372 C 459 360, 465 345, 465 329 A 36 43 0 0 0 429 286 A 30 25 0 0 0 399 311 A 18 17 0 0 0 417 328 C 422 342, 422 350, 412 354 A 40 45 0 0 1 447 372 Z" fill="var(--mascot-body)"/>' +
    '<path class="m-fill" d="M 88 354 C 122 354, 141.8 325.8, 126 301 A 147 147 0 1 1 374 301 C 358.2 325.8, 378 354, 412 354 A 40 45 0 0 1 452 399 A 52 53 0 0 1 400 452 C 380 452, 362 447, 351 434 A 53 53 0 0 1 303 465 A 53 53 0 0 1 250 412 A 53 53 0 0 1 197 465 A 53 53 0 0 1 149 434 C 138 447, 120 452, 100 452 A 52 53 0 0 1 48 399 A 40 45 0 0 1 88 354 Z" fill="var(--mascot-body)"/>' +
    '<path class="m-line" d="M 53 372 C 41 360, 35 345, 35 329 A 36 43 0 0 1 71 286 A 30 25 0 0 1 101 311 A 18 17 0 0 1 83 328 A 13 14 0 0 1 70 314" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path class="m-line" d="M 447 372 C 459 360, 465 345, 465 329 A 36 43 0 0 0 429 286 A 30 25 0 0 0 399 311 A 18 17 0 0 0 417 328 A 13 14 0 0 0 430 314" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path class="m-line" d="M 88 354 C 122 354, 141.8 325.8, 126 301 A 147 147 0 1 1 374 301 C 358.2 325.8, 378 354, 412 354" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path class="m-line" d="M 149 434 C 138 447, 120 452, 100 452 A 52 53 0 0 1 48 399 A 40 45 0 0 1 88 354 A 29 31 0 0 1 117 385 A 21 27 0 0 1 96 412 A 17 17 0 0 1 79 395 A 8 11 0 0 1 86 384" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path class="m-line" d="M 351 434 C 362 447, 380 452, 400 452 A 52 53 0 0 0 452 399 A 40 45 0 0 0 412 354 A 29 31 0 0 0 383 385 A 21 27 0 0 0 404 412 A 17 17 0 0 0 421 395 A 8 11 0 0 0 414 384" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path class="m-line" d="M 250 368 L 250 412 A 53 53 0 0 1 197 465 A 53 53 0 0 1 144 412 A 42 45 0 0 1 186 367 A 34 32 0 0 1 220 399 A 24 27 0 0 1 196 426 A 21 20 0 0 1 175 406 A 8 12 0 0 1 183 394" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path class="m-line" d="M 250 368 L 250 412 A 53 53 0 0 0 303 465 A 53 53 0 0 0 356 412 A 42 45 0 0 0 314 367 A 34 32 0 0 0 280 399 A 24 27 0 0 0 304 426 A 21 20 0 0 0 325 406 A 8 12 0 0 0 317 394" fill="none" stroke="var(--mascot-line)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</g><g class="m-bow">' +
    '<path d="M 211 299 C 211 295, 215 293, 219 295 L 244 307 L 244 325 L 219 337 C 215 339, 211 337, 211 333 Z" fill="var(--mascot-bow)"/>' +
    '<path d="M 289 299 C 289 295, 285 293, 281 295 L 256 307 L 256 325 L 281 337 C 285 339, 289 337, 289 333 Z" fill="var(--mascot-bow)"/>' +
    '<rect x="239" y="304" width="22" height="24" rx="7" fill="var(--mascot-bow)"/>' +
    '</g><rect class="m-eye" x="195" y="176" width="28" height="71" rx="14"/>' +
    '<rect class="m-eye" x="277" y="176" width="28" height="71" rx="14"/>' +
    '<g class="m-hatg"><g transform="translate(332, 92) rotate(27.5)">' +
    '<rect x="-42" y="-64" width="84" height="66" rx="22" class="m-hat" stroke="var(--mascot-hat)" stroke-width="8"/>' +
    '<rect x="-33" y="-18" width="66" height="14" rx="2" class="m-band"/>' +
    '<path class="m-brim" d="M -64 -2 Q 0 11 64 -2" fill="none" stroke="var(--mascot-hat)" stroke-width="15" stroke-linecap="round"/>' +
    '</g></g></svg>';

  document.querySelectorAll('[data-sec-mascot]').forEach(function (el) {
    el.innerHTML = MASCOT;
  });

  var topEl = document.getElementById('secTop');
  if (topEl) {
    window.addEventListener(
      'scroll',
      function () {
        topEl.classList.toggle('scrolled', window.scrollY > 8);
      },
      { passive: true }
    );
  }

  var btn = document.getElementById('secMascotBtn');
  var say = document.getElementById('secMascotSay');
  var notes = [
    'Nada sai ou muda sem o seu “pode”. Você manda nas conexões.',
    'Desconectou um app? O acesso acaba na hora.',
    'Sua memória e seus dados ficam visíveis e editáveis em Você.',
  ];
  var idx = 0;
  if (btn && say) {
    btn.addEventListener('click', function () {
      var svg = btn.querySelector('.mascot');
      if (svg) {
        svg.classList.remove('react');
        void svg.getBoundingClientRect();
        svg.classList.add('react');
      }
      idx = (idx + 1) % notes.length;
      say.textContent = notes[idx];
    });
  }
})();
