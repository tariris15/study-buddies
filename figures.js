/*
 * figures.js — hand-drawn SVG characters and the study scene.
 * Each character contains every pose; CSS shows the right parts for the state
 * (data-state on an ancestor: idle | study | paused | break | cheer).
 * Character local frame: 160 wide, desk top at y = 176, face centre x = 80.
 */
(function (root) {
  'use strict';

  var C = {
    chip: '#C67C45', chipTail: '#B46D3A', chipDark: '#7A4524', paw: '#D99561',
    cream: '#F6E4C6', blush: '#F29C9C', eye: '#2A1A12',
    teal: '#2E7C80', tealDark: '#1E5659', page: '#F7F0E0',
    trex: '#7CC48A', trexDark: '#62A872', trexSnout: '#8FD19C', trexBelly: '#F3EBCB', spike: '#F08A3C',
    plum: '#7B3F6E', plumDark: '#58294F', lamp: '#F0C35A', frame: '#2B2622',
    coat: '#F5F7FA', coatLine: '#C5CED8', shirt: '#CFE0EE',
    sloth: '#A08467', slothDark: '#7E6550', slothFace: '#EADBC3', slothPatch: '#6E5444', slothNose: '#3F2D22',
    bow: '#C9A3E6', bowDark: '#9D72C9', chem: '#B84E7A', chemDark: '#8C3A5C', lilac: '#E7D3F0'
  };

  // A white lab coat over the body (same shape as the body), with a name on the chest.
  function labCoat(cx, cy, rx, ry, shirt, name, ink) {
    var w = name.length * 6.4 + 12;
    return oval(cx, cy, rx, ry, C.coat) +
      '<path d="M66 145 L80 172 L94 145 Z" fill="' + shirt + '"/>' +
      '<path d="M64 146 L76 158 M96 146 L84 158" stroke="' + C.coatLine + '" stroke-width="2" stroke-linecap="round"/>' +
      '<g class="name-tag"><rect x="' + (80 - w / 2) + '" y="148" width="' + w + '" height="14" rx="4" fill="#fff" stroke="' + C.coatLine + '" stroke-width="1.2"/>' +
      '<text x="80" y="158.6" font-size="10.5" font-weight="800" text-anchor="middle" fill="' + ink + '" font-family="Segoe UI, system-ui, sans-serif">' + name + '</text></g>';
  }

  function acorn(cx, cy, s, cls) {
    return '<g class="' + (cls || 'acorn') + '" transform="translate(' + cx + ' ' + cy + ') scale(' + (s || 1) + ')">' +
      '<ellipse cx="0" cy="4" rx="7.5" ry="9" fill="#C98A4B"/>' +
      '<ellipse cx="-2.6" cy="2.5" rx="2" ry="4.2" fill="#E2AD70" opacity=".75"/>' +
      '<path d="M-9.5 -1 C-9.5 -8.5 9.5 -8.5 9.5 -1 C9.5 1.6 -9.5 1.6 -9.5 -1Z" fill="#7A4E2A"/>' +
      '<path d="M-6.5 -3.2 H6.5 M-7.8 -0.8 H7.8" stroke="#5F3B1E" stroke-width=".9"/>' +
      '<path d="M0 -6.5 Q1 -10 3.5 -11" stroke="#5F3B1E" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
      '</g>';
  }

  function star(cx, cy, R, r) {
    var pts = [];
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 5;
      var rad = i % 2 ? r : R;
      pts.push((cx + rad * Math.cos(a)).toFixed(1) + ' ' + (cy + rad * Math.sin(a)).toFixed(1));
    }
    return 'M' + pts.join(' L') + 'Z';
  }

  function eyes(lx, rx, y) {
    function open(x) {
      return '<ellipse cx="' + x + '" cy="' + y + '" rx="7.5" ry="8.5" fill="' + C.eye + '"/>' +
        '<circle cx="' + (x + 2.6) + '" cy="' + (y - 3) + '" r="2.6" fill="#fff"/>' +
        '<circle cx="' + (x - 2.3) + '" cy="' + (y + 3.2) + '" r="1.2" fill="#fff" opacity=".85"/>';
    }
    function arc(x, happy) {
      var y1 = happy ? y + 3 : y - 2, yc = happy ? y - 8 : y + 7;
      return '<path d="M' + (x - 8) + ' ' + y1 + ' Q' + x + ' ' + yc + ' ' + (x + 8) + ' ' + y1 + '" fill="none" stroke="' + C.eye + '" stroke-width="3.6" stroke-linecap="round"/>';
    }
    return '<g class="eyes-open"><g class="look">' + open(lx) + open(rx) + '</g></g>' +
      '<g class="eyes-happy">' + arc(lx, true) + arc(rx, true) + '</g>' +
      '<g class="eyes-sleep">' + arc(lx, false) + arc(rx, false) + '</g>';
  }

  function glasses(lx, rx, y, r) {
    var st = ' fill="none" stroke="' + C.frame + '" stroke-width="3" stroke-linecap="round"';
    return '<g class="glasses">' +
      '<circle cx="' + lx + '" cy="' + y + '" r="' + r + '" fill="#fff" fill-opacity=".18" stroke="' + C.frame + '" stroke-width="3"/>' +
      '<circle cx="' + rx + '" cy="' + y + '" r="' + r + '" fill="#fff" fill-opacity=".18" stroke="' + C.frame + '" stroke-width="3"/>' +
      '<path d="M' + (lx + r) + ' ' + (y - 1) + ' Q' + ((lx + rx) / 2) + ' ' + (y - 7) + ' ' + (rx - r) + ' ' + (y - 1) + '"' + st + '/>' +
      '<path d="M' + (lx - r) + ' ' + (y - 2) + ' L' + (lx - r - 9) + ' ' + (y - 6) + '"' + st + '/>' +
      '<path d="M' + (rx + r) + ' ' + (y - 2) + ' L' + (rx + r + 9) + ' ' + (y - 6) + '"' + st + '/>' +
      '</g>';
  }

  function zzz(x, y) {
    return '<g class="zzz" font-family="Segoe UI, system-ui, sans-serif" font-weight="700" fill="#FBF1DC">' +
      '<text class="z z1" x="' + x + '" y="' + y + '" font-size="14">z</text>' +
      '<text class="z z2" x="' + (x + 12) + '" y="' + (y - 14) + '" font-size="18">z</text>' +
      '<text class="z z3" x="' + (x + 26) + '" y="' + (y - 32) + '" font-size="23">Z</text></g>';
  }

  function oval(cx, cy, rx, ry, fill, extra) {
    return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + fill + '"' + (extra || '') + '/>';
  }

  /* ---------------- chipmunk ---------------- */

  function chipmunk(tilt, coat) {
    var tail =
      '<path d="M106 182 C150 180 172 142 166 98 C161 60 140 36 116 40 C97 44 95 66 111 74 C130 83 140 102 134 126 C128 148 112 158 98 162 Z" fill="' + C.chipTail + '"/>' +
      '<path d="M118 160 C140 150 152 126 150 100 C148 80 138 64 124 58" fill="none" stroke="' + C.cream + '" stroke-width="7" stroke-linecap="round"/>' +
      '<path d="M130 168 C152 158 163 132 160 100 C158 82 152 70 144 62" fill="none" stroke="' + C.chipDark + '" stroke-width="4" stroke-linecap="round"/>';
    var sleeve = coat ? C.coat : C.chip, sleeveDown = coat ? C.coat : C.chipTail;
    var edge = coat ? ' stroke="' + C.coatLine + '" stroke-width="1.5"' : '';
    var body = coat ? labCoat(80, 190, 50, 46, C.shirt, coat, C.tealDark) : oval(80, 190, 50, 46, C.chip) + oval(80, 198, 30, 34, C.cream);
    var armsDown = '<g class="arms-down">' +
      oval(40, 172, 10, 17, sleeveDown, ' transform="rotate(25 40 172)"' + edge) +
      oval(120, 172, 10, 17, sleeveDown, ' transform="rotate(-25 120 172)"' + edge) + '</g>';
    var armL = '<path d="M44 160 C32 142 22 124 15 106" fill="none" stroke="' + sleeve + '" stroke-width="15" stroke-linecap="round"/>' + oval(14, 101, 9, 9, C.paw);
    var armR = '<path d="M116 160 C128 142 138 124 145 106" fill="none" stroke="' + sleeve + '" stroke-width="15" stroke-linecap="round"/>' + oval(146, 101, 9, 9, C.paw);
    var armsUp = '<g class="arms-up"><g class="wave-l">' + armL + '</g><g class="wave-r">' + armR + '</g></g>';
    var face =
      oval(40, 54, 15, 16, C.chipTail) + oval(40, 56, 8, 9, '#E8A07F') +
      oval(120, 54, 15, 16, C.chipTail) + oval(120, 56, 8, 9, '#E8A07F') +
      oval(80, 96, 56, 50, C.chip) +
      // dark stripe on the forehead
      '<path d="M80 47 C86 47 88 60 86 74 C85 80 75 80 74 74 C72 60 74 47 80 47 Z" fill="' + C.chipDark + '"/>' +
      // light stripes above the eyes
      '<path d="M48 82 Q59 71 72 78" fill="none" stroke="' + C.cream + '" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M112 82 Q101 71 88 78" fill="none" stroke="' + C.cream + '" stroke-width="5" stroke-linecap="round"/>' +
      // big cream cheeks + muzzle
      oval(53, 119, 27, 21, C.cream) + oval(107, 119, 27, 21, C.cream) + oval(80, 117, 16, 14, C.cream) +
      oval(43, 117, 9, 6, C.blush, ' opacity=".8"') + oval(117, 117, 9, 6, C.blush, ' opacity=".8"') +
      eyes(61, 99, 95) +
      '<path d="M74 108 Q80 104 86 108 Q83 113 80 113 Q77 113 74 108Z" fill="#5A2E1A"/>' +
      '<path d="M80 113 V117 M73 117 Q76.5 121 80 117 Q83.5 121 87 117" fill="none" stroke="#5A2E1A" stroke-width="2" stroke-linecap="round"/>' +
      '<rect x="76.1" y="119" width="3.7" height="5.2" rx="1" fill="#fff" stroke="#E2D3BF" stroke-width=".6"/>' +
      '<rect x="80.2" y="119" width="3.7" height="5.2" rx="1" fill="#fff" stroke="#E2D3BF" stroke-width=".6"/>' +
      glasses(61, 99, 95, 14);
    var head = '<g class="head" transform="rotate(' + (tilt || 0) + ' 80 140)"><g class="nod">' + face + '</g></g>';
    var back = tail + body + armsDown + head + armsUp + zzz(122, 58);

    var paw = function (x, y) { return oval(x, y, 8, 7, C.paw); };
    var front =
      '<g class="book-up"' + (coat ? ' transform="translate(0 24)"' : '') + '>' +
        '<path d="M40 142 L80 150 L120 142 L120 190 L80 197 L40 190 Z" fill="' + C.teal + '"/>' +
        '<path d="M42 141 L80 148 L118 141" fill="none" stroke="' + C.page + '" stroke-width="3" stroke-linejoin="round"/>' +
        '<path d="M80 150 V197" stroke="' + C.tealDark + '" stroke-width="3"/>' +
        acorn(100, 170, 1.05, 'cover-acorn') +
        paw(43, 148) + paw(117, 148) +
      '</g>' +
      '<g class="book-flat">' +
        '<path d="M38 170 L122 170 L130 180 L30 180 Z" fill="' + C.teal + '"/>' +
        '<rect x="30" y="180" width="100" height="6" rx="1" fill="' + C.page + '"/>' +
        '<path d="M30 183 H130 M30 185 H130" stroke="#E3D6BC" stroke-width=".8"/>' +
        '<rect x="28" y="186" width="104" height="4" rx="2" fill="' + C.tealDark + '"/>' +
        acorn(80, 174, 0.5, 'cover-acorn') +
      '</g>' +
      '<g class="snack"><g class="munch">' + acorn(80, 131, 1.15) + paw(67, 141) + paw(93, 141) + '</g></g>';
    return { back: back, front: front, head: face };
  }

  /* ---------------- T-Rex ---------------- */

  function trex(tilt) {
    var tail =
      '<path d="M110 180 C140 178 160 160 168 132 C171 121 162 117 157 127 C149 147 134 155 108 158 Z" fill="' + C.trexDark + '"/>' +
      '<path d="M163 121 L173 109 L171 126 Z M160 143 L173 139 L164 151 Z M144 162 L156 161 L148 170 Z" fill="' + C.spike + '"/>';
    var body = oval(80, 190, 48, 44, C.trex) + oval(80, 198, 30, 32, C.trexBelly) +
      '<path d="M62 180 Q80 185 98 180 M60 192 Q80 197 100 192" fill="none" stroke="#E1D4AA" stroke-width="2" stroke-linecap="round"/>';
    var armsDown = '<g class="arms-down">' +
      oval(50, 164, 8, 5, C.trexDark, ' transform="rotate(35 50 164)"') +
      oval(110, 164, 8, 5, C.trexDark, ' transform="rotate(-35 110 164)"') + '</g>';
    var claw = ' fill="none" stroke="' + C.trexDark + '" stroke-width="2.5" stroke-linecap="round"';
    var armsUp = '<g class="arms-up">' +
      '<g class="wave-l"><path d="M46 154 L33 136" fill="none" stroke="' + C.trex + '" stroke-width="10" stroke-linecap="round"/><path d="M31 133 l-5 -3 M33 131 l-1 -6"' + claw + '/></g>' +
      '<g class="wave-r"><path d="M114 154 L127 136" fill="none" stroke="' + C.trex + '" stroke-width="10" stroke-linecap="round"/><path d="M129 133 l5 -3 M127 131 l1 -6"' + claw + '/></g>' +
      '</g>';
    var face =
      '<path d="M56 52 L62 28 L74 44 Z M71 42 L80 18 L89 42 Z M86 44 L98 28 L104 52 Z" fill="' + C.spike + '" stroke="' + C.spike + '" stroke-width="3" stroke-linejoin="round"/>' +
      oval(80, 92, 60, 54, C.trex) +
      oval(80, 116, 36, 22, C.trexSnout) +
      oval(38, 106, 10, 6, C.blush, ' opacity=".8"') + oval(122, 106, 10, 6, C.blush, ' opacity=".8"') +
      eyes(58, 102, 86) +
      oval(73, 104, 2, 2.4, '#3E6E48') + oval(87, 104, 2, 2.4, '#3E6E48') +
      '<path d="M69 120.3 L72.5 127.5 L76 121.6 Z M84 121.6 L87.5 127.5 L91 120.3 Z" fill="#fff" stroke="#DDE6DA" stroke-width=".6" stroke-linejoin="round"/>' +
      '<path d="M62 116 Q80 128 98 116" fill="none" stroke="#2F5A3A" stroke-width="3" stroke-linecap="round"/>' +
      glasses(58, 102, 86, 15);
    var head = '<g class="head" transform="rotate(' + (tilt || 0) + ' 80 140)"><g class="nod">' + face + '</g></g>';
    var back = tail + body + armsDown + head + armsUp + zzz(128, 58);

    var hand = function (x, y) { return oval(x, y, 6, 5, C.trex); };
    var front =
      '<g class="book-up">' +
        '<path d="M40 142 L80 150 L120 142 L120 190 L80 197 L40 190 Z" fill="' + C.plum + '"/>' +
        '<path d="M42 141 L80 148 L118 141" fill="none" stroke="' + C.page + '" stroke-width="3" stroke-linejoin="round"/>' +
        '<path d="M80 150 V197" stroke="' + C.plumDark + '" stroke-width="3"/>' +
        '<path d="' + star(100, 171, 10, 4.3) + '" fill="#F6C85C"/>' +
        hand(44, 147) + hand(116, 147) +
      '</g>' +
      '<g class="book-flat">' +
        '<path d="M38 170 L122 170 L130 180 L30 180 Z" fill="' + C.plum + '"/>' +
        '<rect x="30" y="180" width="100" height="6" rx="1" fill="' + C.page + '"/>' +
        '<path d="M30 183 H130 M30 185 H130" stroke="#E3D6BC" stroke-width=".8"/>' +
        '<rect x="28" y="186" width="104" height="4" rx="2" fill="' + C.plumDark + '"/>' +
        '<path d="' + star(80, 175, 4.5, 2) + '" fill="#F6C85C"/>' +
      '</g>' +
      '<g class="snack"><g class="munch">' +
        '<path d="M88 126 L103 111" stroke="#FFF7E8" stroke-width="6" stroke-linecap="round"/>' +
        oval(104, 107, 4.2, 4.2, '#FFF7E8') + oval(107.5, 111, 4.2, 4.2, '#FFF7E8') +
        oval(80, 132, 15, 11, '#B9662F', ' transform="rotate(-40 80 132)"') +
        oval(75, 129, 5, 3, '#D98B4E', ' transform="rotate(-40 75 129)"') +
        hand(68, 141) + hand(92, 141) +
      '</g></g>';
    return { back: back, front: front, head: face };
  }


  /* ---------------- sloth (a chemist, in a lab coat) ---------------- */

  function sloth(tilt, name) {
    var body = labCoat(80, 190, 48, 44, C.lilac, name || 'Giulia', C.chemDark);
    var edge = ' stroke="' + C.coatLine + '" stroke-width="1.5"';
    var armsDown = '<g class="arms-down">' +
      oval(38, 174, 10, 19, C.coat, ' transform="rotate(22 38 174)"' + edge) +
      oval(122, 174, 10, 19, C.coat, ' transform="rotate(-22 122 174)"' + edge) + '</g>';
    var claws = function (x, y, dir) {
      return '<path d="M' + (x - 5) + ' ' + y + ' l' + (-3 * dir) + ' -7 M' + x + ' ' + (y - 2) + ' l0 -8 M' + (x + 5) + ' ' + y + ' l' + (3 * dir) + ' -7" fill="none" stroke="' + C.slothNose + '" stroke-width="2.2" stroke-linecap="round"/>';
    };
    var armL = '<path d="M44 160 C38 148 33 138 29 128" fill="none" stroke="' + C.coat + '" stroke-width="16" stroke-linecap="round"/>' +
      '<path d="M29 128 C26 118 22 108 18 100" fill="none" stroke="' + C.sloth + '" stroke-width="12" stroke-linecap="round"/>' + claws(17, 97, 1);
    var armR = '<path d="M116 160 C122 148 127 138 131 128" fill="none" stroke="' + C.coat + '" stroke-width="16" stroke-linecap="round"/>' +
      '<path d="M131 128 C134 118 138 108 142 100" fill="none" stroke="' + C.sloth + '" stroke-width="12" stroke-linecap="round"/>' + claws(143, 97, -1);
    var armsUp = '<g class="arms-up"><g class="wave-l">' + armL + '</g><g class="wave-r">' + armR + '</g></g>';
    var goggles = '<g class="glasses">' +
      '<path d="M30 96 L44 96 M116 96 L130 96" stroke="#3E7C8C" stroke-width="4" stroke-linecap="round"/>' +
      '<rect x="44" y="86" width="33" height="25" rx="10" fill="#CFEFF5" fill-opacity=".3" stroke="#3E7C8C" stroke-width="3.2"/>' +
      '<rect x="83" y="86" width="33" height="25" rx="10" fill="#CFEFF5" fill-opacity=".3" stroke="#3E7C8C" stroke-width="3.2"/>' +
      '<path d="M77 96 Q80 92 83 96" fill="none" stroke="#3E7C8C" stroke-width="3"/></g>';
    var face =
      // a soft tuft of fur on top, and a pink bow
      '<path d="M64 50 Q70 34 78 46 Q84 32 90 46 Q98 36 98 52 Z" fill="' + C.slothDark + '"/>' +
      oval(80, 96, 57, 50, C.sloth) +
      oval(80, 104, 45, 37, C.slothFace) +
      // the dark band round each eye that every sloth has
      oval(59, 101, 15, 9.5, C.slothPatch, ' transform="rotate(24 59 101)"') +
      oval(101, 101, 15, 9.5, C.slothPatch, ' transform="rotate(-24 101 101)"') +
      oval(46, 118, 8, 5, C.blush, ' opacity=".85"') + oval(114, 118, 8, 5, C.blush, ' opacity=".85"') +
      eyes(60, 100, 99) +
      oval(80, 114, 8, 5.5, C.slothNose) + oval(77.5, 112.5, 2.2, 1.4, '#fff', ' opacity=".6"') +
      '<path d="M72 121 Q80 128 88 121" fill="none" stroke="' + C.slothNose + '" stroke-width="2.6" stroke-linecap="round"/>' +
      '<g transform="translate(114 54) rotate(18)">' +
        '<path d="M0 0 L-15 -9 Q-19 0 -15 9 Z M0 0 L15 -9 Q19 0 15 9 Z" fill="' + C.bow + '" stroke="' + C.bow + '" stroke-width="2" stroke-linejoin="round"/>' +
        '<circle r="4.5" fill="' + C.bowDark + '"/></g>' +
      goggles;
    var head = '<g class="head" transform="rotate(' + (tilt || 0) + ' 80 140)"><g class="nod">' + face + '</g></g>';
    var back = body + armsDown + head + armsUp + zzz(126, 58);

    var hand = function (x, y) { return oval(x, y, 7, 6, C.sloth); };
    var flask = function (x, y, k) {
      return '<g transform="translate(' + x + ' ' + y + ') scale(' + k + ')">' +
        '<path d="M-4 -12 H4 V-5 L11 8 Q12 11 9 11 H-9 Q-12 11 -11 8 L-4 -5 Z" fill="#F7F0E0"/>' +
        '<path d="M-7.6 2 H7.6 L10.4 7.6 Q11 10 8.6 10 H-8.6 Q-11 10 -10.4 7.6 Z" fill="#7FD3C3"/>' +
        '<circle cx="-2" cy="-16" r="1.8" fill="#F7F0E0"/><circle cx="3" cy="-20" r="1.3" fill="#F7F0E0"/></g>';
    };
    var front =
      '<g class="book-up" transform="translate(0 24)">' +
        '<path d="M40 142 L80 150 L120 142 L120 190 L80 197 L40 190 Z" fill="' + C.chem + '"/>' +
        '<path d="M42 141 L80 148 L118 141" fill="none" stroke="' + C.page + '" stroke-width="3" stroke-linejoin="round"/>' +
        '<path d="M80 150 V197" stroke="' + C.chemDark + '" stroke-width="3"/>' +
        flask(100, 172, 1) +
        hand(44, 147) + hand(116, 147) +
      '</g>' +
      '<g class="book-flat">' +
        '<path d="M38 170 L122 170 L130 180 L30 180 Z" fill="' + C.chem + '"/>' +
        '<rect x="30" y="180" width="100" height="6" rx="1" fill="' + C.page + '"/>' +
        '<path d="M30 183 H130 M30 185 H130" stroke="#E3D6BC" stroke-width=".8"/>' +
        '<rect x="28" y="186" width="104" height="4" rx="2" fill="' + C.chemDark + '"/>' +
        flask(80, 176, 0.42) +
      '</g>' +
      // a break: a fresh leaf, the sloth's favourite snack
      '<g class="snack"><g class="munch">' +
        oval(80, 132, 16, 8, '#7CC48A', ' transform="rotate(-30 80 132)"') +
        '<path d="M68 139 L92 125" stroke="#4E9A5E" stroke-width="1.8" stroke-linecap="round"/>' +
        hand(68, 141) + hand(92, 141) +
      '</g></g>';
    return { back: back, front: front, head: face };
  }

  function draw(kind, tilt, coat) { return kind === 'trex' ? trex(tilt) : kind === 'sloth' ? sloth(tilt) : chipmunk(tilt, coat); }

  function placed(kind, cx, scale, tilt, deskY, coat) {
    var f = draw(kind, tilt, coat);
    var tr = 'translate(' + (cx - 80 * scale) + ' ' + (deskY - 176 * scale) + ') scale(' + scale + ')';
    return {
      back: '<g transform="' + tr + '"><g class="fig-back fig-' + kind + '">' + f.back + '</g></g>',
      front: '<g transform="' + tr + '"><g class="fig-front fig-' + kind + '">' + f.front + '</g></g>'
    };
  }

  function lineup(mode, deskY) {
    if (mode === 'both') return [placed('chipmunk', 258, 1.15, 6, deskY), placed('trex', 408, 1.15, -6, deskY)];
    // Siri (the chipmunk, in a lab coat) studies with Giulia, a chemist sloth
    if (mode === 'lab') return [placed('chipmunk', 258, 1.15, 6, deskY, 'Siri'), placed('sloth', 408, 1.15, -6, deskY)];
    return [placed(mode === 'trex' ? 'trex' : 'chipmunk', 340, 1.25, 0, deskY)];
  }

  var PILE = [
    [542, 242], [564, 242], [586, 242], [608, 242],
    [553, 221], [575, 221], [597, 221],
    [564, 200], [586, 200],
    [575, 179]
  ];

  /* ---------------- the scene ---------------- */

  function scene(mode) {
    var deskY = 246;
    var figs = lineup(mode, deskY);
    var backs = figs.map(function (f) { return f.back; }).join('');
    var fronts = figs.map(function (f) { return f.front; }).join('');
    var stars = [[262, 62, 1.6], [300, 90, 1.1], [395, 58, 1.3], [430, 104, 1], [350, 70, 0.9]].map(function (p) {
      return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + p[2] + '" fill="#FBF1DC" opacity=".55"/>';
    }).join('');
    var acorns = PILE.map(function (p, i) {
      return '<g class="pile-acorn" data-i="' + i + '">' + acorn(p[0], p[1], 1.2) + '</g>';
    }).join('');
    var grain = '<path d="M20 288 C120 282 200 296 320 288 S520 280 620 290 M40 310 C160 304 260 316 380 308 S560 300 630 310" fill="none" stroke="#86512F" stroke-width="2" opacity=".55"/>';
    return '<svg class="buddies scene-svg" viewBox="0 30 640 300" preserveAspectRatio="xMidYMax meet" role="presentation" focusable="false" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><linearGradient id="beamGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F0C35A" stop-opacity=".5"/><stop offset="1" stop-color="#F0C35A" stop-opacity=".06"/></linearGradient>' +
      '<radialGradient id="glowGrad"><stop offset="0" stop-color="#FFE9A8" stop-opacity=".9"/><stop offset="1" stop-color="#FFE9A8" stop-opacity="0"/></radialGradient></defs>' +
      // window on the wall
      '<g class="window"><rect x="236" y="42" width="196" height="150" rx="20" fill="#FFFFFF" fill-opacity=".06"/>' +
      '<path d="M334 42 V192 M236 117 H432" stroke="#FFFFFF" stroke-opacity=".08" stroke-width="5"/>' +
      '<circle cx="404" cy="76" r="13" fill="#FBF1DC" opacity=".75"/><circle cx="410" cy="71" r="11" fill="currentColor" class="moon-cut"/>' + stars + '</g>' +
      backs +
      '<g class="heart" transform="translate(333 74) scale(.8)"><g class="beat"><path d="M0 -6 C-12 -18 -26 -8 -18 4 L0 22 L18 4 C26 -8 12 -18 0 -6Z" fill="#F07A8A"/><ellipse cx="-12" cy="-6" rx="4" ry="2.5" fill="#fff" opacity=".55" transform="rotate(-30 -12 -6)"/></g></g>' +
      // desk
      '<rect x="0" y="' + deskY + '" width="640" height="22" fill="#C58A57"/>' +
      '<rect x="0" y="' + deskY + '" width="640" height="3" fill="#DDA676"/>' +
      '<rect x="0" y="268" width="640" height="62" fill="#9C613A"/>' + grain +
      // lamp light (behind the lamp, over the desk)
      '<g transform="translate(-22 0)"><g class="lamp-light"><path class="beam" d="M146 160 L182 140 L380 250 L168 250 Z" fill="url(#beamGrad)"/>' +
      '<ellipse class="beam" cx="275" cy="253" rx="105" ry="9" fill="#F0C35A" opacity=".35"/></g>' +
      // lamp
      '<g class="lamp"><ellipse cx="92" cy="251" rx="30" ry="7" fill="#C99A35"/><rect x="66" y="244" width="52" height="8" rx="4" fill="#E2B44C"/>' +
      '<path d="M92 246 L80 172 L134 116" fill="none" stroke="#E2B44C" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="80" cy="172" r="6" fill="#C99A35"/>' +
      '<circle class="glow" cx="164" cy="150" r="34" fill="url(#glowGrad)"/>' +
      '<path d="M126 118 Q132 98 150 100 L183 140 Q172 161 146 161 Z" fill="' + C.lamp + '"/>' +
      '<path d="M146 161 Q172 161 183 140" fill="none" stroke="#D8A63E" stroke-width="3"/>' +
      '<circle class="bulb" cx="166" cy="149" r="8"/></g></g>' +
      acorns +
      // progress bar along the desk edge
      '<rect x="16" y="262" width="608" height="7" rx="3.5" fill="#6E4127" opacity=".65"/>' +
      '<rect class="progress-fill" x="16" y="262" width="0" height="7" rx="3.5" fill="' + C.lamp + '"/>' +
      fronts +
      '</svg>';
  }

  // Characters without the desk, for widgets: they peek up from the bottom.
  function standalone(mode) {
    var parts, vb;
    if (mode === 'both' || mode === 'lab') {
      var a = draw('chipmunk', 6, mode === 'lab' ? 'Siri' : ''), b = draw(mode === 'lab' ? 'sloth' : 'trex', -6);
      parts = '<g class="fig-back">' + a.back + '</g><g transform="translate(138 0)" class="fig-back fig-' + (mode === 'lab' ? 'sloth' : 'trex') + '">' + b.back + '</g>';
      vb = '-6 6 322 180';
    } else {
      parts = '<g class="fig-back">' + draw(mode === 'trex' ? 'trex' : 'chipmunk', 0).back + '</g>';
      vb = '-6 6 186 180';
    }
    return '<svg class="buddies buddy-svg" viewBox="' + vb + '" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">' + parts + '</svg>';
  }

  function appIcon() {
    return '<svg class="buddies app-icon-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">' +
      '<rect width="100" height="100" rx="23" fill="#F0C35A"/>' +
      '<circle cx="50" cy="50" r="40" fill="#FFF1C4" opacity=".45"/>' +
      '<g transform="translate(50 54) scale(.76) translate(-80 -96)">' + chipmunk(0).head + '</g></svg>';
  }

  function smallAcorn() {
    return '<svg class="acorn-svg" viewBox="-11 -12 22 26" aria-hidden="true" focusable="false">' + acorn(0, 0, 1) + '</svg>';
  }

  root.Figures = { scene: scene, standalone: standalone, appIcon: appIcon, smallAcorn: smallAcorn, pileSize: PILE.length };
})(typeof globalThis !== 'undefined' ? globalThis : this);
