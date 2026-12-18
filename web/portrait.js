// A single local illustration. Only the speaking level and scene name enter the portrait.
(() => {
  const view = document.getElementById('portrait');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  view.innerHTML = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 680" preserveAspectRatio="xMidYMid slice" focusable="false">
    <style>
      #portrait { --wall:#ccd8e5; }
      #portrait[data-scene="car"] { --wall:#a0beb2; }
      #portrait[data-scene="custom"] { --wall:#d7ad90; }
      .eyes { transform-origin:300px 249px; }
      .head { transform-origin:300px 494px; }
      .mouth { transform-origin:300px 378px; transition:transform 68ms linear; }
      .brows { transition:transform .28s ease-out; }
      #portrait[data-speaking] .brows { transform:translateY(-3px); }
      @media (prefers-reduced-motion:no-preference) {
        .eyes { animation:eye-blink 6.1s linear infinite; }
        .head { animation:listen 11s ease-in-out infinite; }
        @keyframes eye-blink { 0%,32%,35%,91%,94%,100% { transform:scaleY(1); } 33.6%,92.5% { transform:scaleY(.04); } }
        @keyframes listen { 0%,100% { transform:rotate(-1deg); } 25% { transform:rotate(.5deg) translateY(2px); } 55% { transform:rotate(.9deg) translateY(-2px); } 78% { transform:rotate(-.6deg) translateY(1px); } }
      }
    </style>
    <defs>
      <linearGradient id="room" x2="1" y2=".6">
        <stop stop-color="#fff5d2"/><stop offset="1" stop-color="var(--wall)"/>
      </linearGradient>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stop-color="#96b9c9"/><stop offset=".6" stop-color="#f8eaca"/><stop offset="1" stop-color="#edb788"/>
      </linearGradient>
      <pattern id="plaid" width="104" height="104" patternUnits="userSpaceOnUse" patternTransform="rotate(-16)">
        <rect width="104" height="104" fill="#192b3c"/>
        <path d="M25 0V104" stroke="#1b5498" stroke-width="42"/>
        <path d="M0 22H104" stroke="#245989" stroke-width="37" opacity=".8"/>
        <path d="M78 0V104M0 77H104" stroke="#f3c53d" stroke-width="24" opacity=".69"/>
        <path d="M78 0V104M0 77H104" stroke="#ffe25c" stroke-width="13" opacity=".88"/>
        <path d="M54 0V104M0 53H104M5 0V104M0 4H104" stroke="#e5cb72" stroke-width="2.2" opacity=".78"/>
        <path d="M21 0V104M0 23H104M80 0V104M0 80H104" stroke="#162639" stroke-width="3" opacity=".55"/>
        <path d="M0 0H104V104" fill="none" stroke="#171e2b" stroke-width="5"/>
      </pattern>
      <pattern id="fold" href="#plaid" patternTransform="rotate(28) scale(.8)"/>
      <linearGradient id="jacket" x2="1" y2=".35">
        <stop stop-color="#ffeac1" stop-opacity=".28"/><stop offset=".47" stop-color="#122344" stop-opacity="0"/>
        <stop offset="1" stop-color="#0e1a31" stop-opacity=".48"/>
      </linearGradient>
      <radialGradient id="skin" cx=".35" cy=".36" r=".72">
        <stop stop-color="#ffdec4"/><stop offset=".64" stop-color="#efb99e"/><stop offset="1" stop-color="#bb7969"/>
      </radialGradient>
      <linearGradient id="neck" x2=".28" y2="1">
        <stop stop-color="#7c4c42"/><stop offset=".56" stop-color="#d79880"/><stop offset="1" stop-color="#f6c6ab"/>
      </linearGradient>
      <linearGradient id="hair" x2=".8" y2=".6">
        <stop stop-color="#90654b"/><stop offset=".28" stop-color="#573d33"/><stop offset=".6" stop-color="#392a28"/><stop offset="1" stop-color="#281e20"/>
      </linearGradient>
      <radialGradient id="cheek"><stop stop-color="#d86e60" stop-opacity=".26"/><stop offset="1" stop-color="#c1684e" stop-opacity="0"/></radialGradient>
      <linearGradient id="iris" x2="0" y2="1"><stop stop-color="#1b1515"/><stop offset="1" stop-color="#69402c"/></linearGradient>
      <filter id="soft"><feGaussianBlur stdDeviation="3.5"/></filter>
      <g id="eye">
        <path d="M204 255Q235 221 269 254Q233 265 204 255" fill="#fff5ec"/>
        <circle cx="238" cy="248" r="13.8" fill="#2c1e1c"/><circle cx="238" cy="248" r="11.6" fill="url(#iris)"/>
        <circle cx="238" cy="248" r="8" fill="#171419"/>
        <circle cx="233" cy="243" r="3.1" fill="#fffdf3"/><circle cx="244" cy="251" r="1.5" fill="#cfa87a"/>
        <path d="M201 256Q230 216 268 250L271 256Q235 226 201 256" fill="#462c26"/>
        <path d="M204 244Q231 222 260 239M215 260Q239 266 257 260" stroke="#a35e54" stroke-width="1.8" opacity=".69" fill="none" stroke-linecap="round"/>
        <path d="M211 264Q228 274 261 266Q234 282 211 264" fill="#a76b5c" opacity=".28"/>
      </g>
    </defs>

    <path fill="url(#room)" d="M0 0H600V680H0z"/>
    <g filter="url(#soft)">
      <path fill="url(#sky)" d="M-20 -20H154V478H-20Z"/>
      <path fill="#74929b" opacity=".43" d="M-10 340V193H26V216H51V318H73V275H94V259H127V372z"/>
      <path stroke="#fff4d8" stroke-width="14" d="M53 -5V450M-4 153H155M144 -5V456"/>
      <path fill="#fff4d8" d="M-5 390H170V416H-5Z"/>
      <path fill="#ffefd7" opacity=".38" d="M154 210 610 44V145L154 325Z"/>
      <path fill="#995f46" d="M459 10H620V169H459Z"/><path fill="#f3dec7" d="M468 20H620V160H468Z"/>
      <circle cx="557" cy="79" r="42" fill="#d56845"/><path fill="#455e57" d="M482 146V77Q540 75 555 146"/>
      <path fill="#82523b" d="M427 326H620V343H427zm0 156H620v18H427z"/>
      <path stroke="#f8d3a9" stroke-width="5" d="M427 324H620M427 480H620"/>
      <path d="M480 378V480" stroke="#eac297" stroke-width="24"/><path d="M503 362V480" stroke="#5b7767" stroke-width="17"/>
      <path d="M528 383V480" stroke="#a34e32" stroke-width="29"/><path d="M551 364 579 477" stroke="#f6ddb6" stroke-width="15"/>
      <path d="M540 297Q549 240 529 214M542 272Q544 244 583 229" fill="none" stroke="#535d35" stroke-width="4"/>
      <path d="M534 238Q492 237 490 196Q526 196 534 238M547 256Q552 209 599 221Q593 251 547 256M541 270Q507 276 494 242Q521 239 541 270M536 232Q525 197 561 182Q563 210 536 232" fill="#4e714c"/>
      <path fill="#ae5a39" d="M506 275H573L565 323H515Z"/><path fill="#da8254" d="M506 275H544L540 323H515Z"/>
    </g>
    <path d="M0 680V454L150 428L576 503L600 534V680" fill="#683f37" opacity=".18"/>

    <!-- White crew neck and folded plaid overshirt -->
    <path d="M-20 689V575Q82 523 149 480Q300 397 456 481Q528 522 620 564V689Z" fill="url(#plaid)"/>
    <path d="M-20 689V575Q82 523 149 480Q300 397 456 481Q528 522 620 564V689Z" fill="url(#jacket)"/>
    <path d="M80 660Q118 455 216 456L409 456Q500 469 513 650" fill="#192034"/>
    <path fill="url(#neck)" d="M204 389L399 386Q395 486 416 521Q405 622 301 624Q204 617 177 520Q209 486 204 389"/>
    <path d="M204 414Q296 552 397 452L398 413L201 385" fill="#683e3a" opacity=".27"/>
    <path d="M136 690 140 547L193 491Q184 532 217 570Q302 652 385 573Q421 538 406 493L474 545L480 692" fill="#f3f6f7"/>
    <path d="M190 504C176 602 299 652 368 596Q428 559 413 513" fill="none" stroke="#cdd8e1" stroke-width="8"/>
    <path d="M201 452Q95 462 53 547L29 597L89 578L63 623L150 688L167 681Q138 564 201 452M397 453Q452 457 484 502L538 579L492 576L532 619L451 694H427Q452 572 397 453" fill="url(#fold)" stroke="#21334a" stroke-width="4"/>
    <path d="M55 548Q147 473 198 458Q131 579 151 689H171Q134 578 197 459Q114 463 55 548" fill="#0b182c" opacity=".68"/>
    <path d="M401 463Q470 510 480 555L462 559L484 601L438 684Q460 560 401 463" fill="#132443" opacity=".35"/>
    <path d="M57 558Q128 480 189 462M414 477Q462 490 492 542" fill="none" stroke="#ffe182" opacity=".7" stroke-width="4"/>

    <g class="head">
      <!-- Long oval face, tapered lower jaw and ears -->
      <path d="M169 267C144 238 139 273 151 314L158 337Q167 351 184 341L188 288M426 266C452 241 459 272 448 312L442 333Q436 349 418 340L415 292" fill="#d8947f"/>
      <path d="M158 279Q161 268 169 288L172 314M439 275Q436 270 428 285L424 314" fill="none" stroke="#a2574c" stroke-width="4" stroke-linecap="round"/>
      <path d="M159 228C152 129 209 77 310 78C389 82 448 121 439 234L428 306L413 370C407 401 383 429 352 451Q300 489 249 454Q196 418 187 371L172 306Z" fill="url(#skin)"/>
      <path d="M172 266Q160 183 211 115Q180 194 190 288L205 370Q212 411 252 455Q202 421 188 375Z" fill="#ffead0" opacity=".4"/>
      <path d="M393 139L435 194L425 311L410 375Q398 424 344 456Q387 415 393 378L413 286Q421 192 393 139" fill="#9c574c" opacity=".22"/>
      <path d="M189 351Q204 401 253 428L298 439L342 427Q397 395 412 351Q410 408 351 452Q298 490 248 453Q192 414 189 351" fill="#604946" opacity=".095"/>
      <ellipse cx="227" cy="301" rx="54" ry="38" fill="url(#cheek)"/>
      <ellipse cx="376" cy="301" rx="53" ry="38" fill="url(#cheek)"/>
      <circle cx="346" cy="289" r="1.8" fill="#985842" opacity=".6"/>
      <circle cx="205" cy="395" r="1.8" fill="#895546" opacity=".7"/>

      <g class="brows" fill="#583e36">
        <path d="M181 227Q212 201 246 208L266 213Q273 220 265 222L241 219Q220 217 181 227"/>
        <path d="M335 219Q331 212 344 209Q388 201 416 226L384 218L348 219Q339 222 335 219"/>
      </g>
      <g class="eyes"><use href="#eye"/><use href="#eye" transform="translate(600 -1) scale(-1 1)"/></g>
      <path d="M287 239Q285 289 264 319Q254 335 280 339L302 343L328 337Q346 332 333 313L314 273L318 312Q292 306 278 317Z" fill="#b06858" opacity=".32"/>
      <path d="M268 326Q279 321 289 329L309 329Q322 319 333 325Q320 337 300 340Q283 338 268 326" fill="#c47b68"/>
      <path d="M272 330Q278 327 284 331M317 330Q323 326 327 328" stroke="#7d443a" stroke-width="3.3" stroke-linecap="round" fill="none"/>
      <path d="M297 296L293 313Q297 318 303 315" fill="none" stroke="#ffe7ce" stroke-width="5.5" stroke-linecap="round" opacity=".67"/>
      <path d="M258 344Q243 351 235 373M342 341Q362 356 366 372" fill="none" stroke="#b37c68" stroke-width="3" opacity=".31" stroke-linecap="round"/>
      <path d="M276 400Q300 406 324 399Q306 412 276 400" fill="#9e6153" opacity=".38"/>

      <g class="mouth">
        <path d="M241 375Q268 376 287 372Q298 371 301 374Q311 370 320 372Q341 375 360 374Q338 394 301 393Q265 393 241 375" fill="#b96b62"/>
        <path d="M246 377Q302 384 355 376Q333 395 299 393Q262 392 246 377" fill="#d1877a"/>
        <path id="opening" fill="#522b2a" d="M239 375Q301 381 361 374Q305 389 239 375Z"/>
        <path id="teeth" fill="#fff3e5"/>
        <path id="lower-lip" stroke="#f6ad99" stroke-linecap="round" stroke-width="3" fill="none"/>
      </g>
      <path d="M238 377q3-5 8-3m109-1q6-2 8 4" stroke-linecap="round" stroke-width="2.8" stroke="#855041" fill="none"/>

      <!-- Short swept brown hair, loose front curl and warm highlights -->
      <path d="M165 265C128 182 180 65 285 69Q461 66 431 266Q423 222 395 181Q330 184 294 175Q246 179 205 136Q171 155 165 265Z" fill="#834937" opacity=".21"/>
      <path d="M165 277L148 222Q123 161 164 112Q143 121 129 142Q149 95 194 78L176 78Q200 55 244 55L233 48Q259 48 291 35L282 46Q309 34 333 36L321 44Q395 46 424 86C457 117 477 175 454 206L439 273L428 289Q436 226 396 167Q368 174 325 159Q273 175 247 148L208 119Q174 148 169 226L171 288Z" fill="url(#hair)"/>
      <path d="M191 104Q228 87 259 108C318 152 357 137 407 156Q361 131 340 112Q390 148 447 138Q419 114 414 99Q446 148 453 183Q431 172 420 146Q407 160 382 155Q302 157 266 134L219 105Z" fill="#160f17" opacity=".37"/>
      <path d="M195 98C151 142 184 189 211 204Q175 173 213 109M204 91Q170 153 197 182Q179 150 220 105M320 148Q355 183 411 158Q383 166 351 141" fill="#49332b"/>
      <path d="M185 92Q153 119 141 163M184 111Q216 62 301 52M221 75Q270 62 315 86Q364 112 407 105M248 88Q286 93 316 115Q359 146 415 145M312 56Q358 64 390 91" fill="none" stroke="#aa7960" stroke-width="5" stroke-linecap="round" opacity=".35"/>
      <path d="M152 180Q132 111 207 73M132 127Q174 69 236 61M208 65Q247 32 288 55M275 52Q306 31 353 48M370 63Q430 71 450 140M184 167Q185 111 208 103M223 113Q252 164 304 165M261 90Q338 142 421 126M370 102Q424 125 452 178M161 213Q151 184 171 142" stroke="#69493b" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M206 85Q177 124 185 170Q170 102 206 85M298 47Q349 40 400 85Q349 60 298 47" fill="#b88b60" opacity=".32"/>
    </g>
  </svg>`;
  const opening = view.querySelector('#opening');
  const teeth = view.querySelector('#teeth');
  const lip = view.querySelector('#lower-lip');
  const mouth = view.querySelector('.mouth');
  const assertParts = [opening, teeth, lip, mouth];
  console.assert(assertParts.every(Boolean), 'The talking portrait needs all four mouth layers.');
  let last = -1;
  function speak(level) {
    // Voice energy approximates jaw movement. Phoneme timing would need a separate speech signal.
    const amount = reduced.matches ? 0 : Math.round(Math.max(0, Math.min(1, level || 0)) * 12);
    if (amount === last) return;
    last = amount;
    view.toggleAttribute('data-speaking', amount > 0);
    mouth.style.transform = 'scale(' + (1 - amount * .019) + ',' + (1 + amount * .045) + ')';
    opening.setAttribute('d', 'M239 375Q301 ' + (381 - amount * .6) + ' 361 374Q305 ' + (389 + amount * 2.1) + ' 239 375Z');
    teeth.setAttribute('d', amount < 3 ? '' : 'M252 376Q302 ' + (380 - amount * .45) + ' 348 375Q302 ' + (384 + amount * .32) + ' 252 376');
    lip.setAttribute('d', 'M287 ' + (388 + amount * .72) + 'q12 2 23 0');
  }
  function scene(mode) {
    view.dataset.scene = mode;
    speak(0);
  }
  reduced.addEventListener('change', () => speak(0));
  window.portrait = { scene, speak };
  scene('pitch');
})();
