// Interior Mapping: Räume hinter den Fenstern. Es gibt sie nicht als Körper; der Shader schickt den Blickstrahl durch die Scheibe
// und rechnet aus, wo er im gedachten Zimmer auf Wand, Boden, Decke oder Möbel trifft.
export const ROOMS = `
uniform float rooms, sky, time; uniform vec3 sunDir, sunCol;
float bx(vec2 p, vec2 c, vec2 s){ vec2 d = abs(p - c) - s; return step(max(d.x, d.y), 0.); }
float k1(float k, float n){ return fract(k * (13.7 + n * 7.31) + n * .37); }
/** Möbel und Leute stehen als flache Scheiben im Raum. p: Meter, x ab Raummitte, y ab Boden. Ergebnis: Farbe, Deckung; glow leuchtet selbst */
vec4 stuff(vec2 p, float k, float office, float on, float W, inout vec3 glow){
  vec4 c = vec4(0.); float a = k1(k, 1.), b = k1(k, 2.), m;
  if (office > .5) { float q = p.x + a * 2., id = floor(q / 2.3), r = fract(sin(id * 12.9 + k * 78.2) * 437.5); vec2 l = vec2(q - (id + .5) * 2.3, p.y);
    m = max(bx(l, vec2(0., .74), vec2(.85, .04)), max(bx(l, vec2(-.8, .37), vec2(.04, .37)), bx(l, vec2(.8, .37), vec2(.04, .37)))); c = mix(c, vec4(.42, .30, .20, 1.), m);
    m = bx(l, vec2(.15, 1.08), vec2(.33, .21)); c = mix(c, vec4(.04, .05, .07, 1.), m); glow += vec3(.25, .5, .85) * bx(l, vec2(.15, 1.08), vec2(.29, .17)) * step(.35, r) * (.25 + .5 * on);
    if (r > .5) { vec2 h = l - vec2(-.35, 1.28); m = max(step(length(h), .13), step(length((l - vec2(-.35, .8)) / vec2(.25, .38)), 1.)); vec3 s = l.y > 1.14 ? vec3(.62, .42, .32) : mix(vec3(.16, .24, .42), vec3(.7, .68, .66), step(.75, r)); c = mix(c, vec4(s, 1.), m); }
  } else { float s = (a - .5) * max(0., W - 2.4); vec2 l = p - vec2(s, 0.); vec3 t = mix(vec3(.50, .20, .16), mix(vec3(.18, .32, .36), vec3(.55, .48, .36), step(.6, b)), step(.33, b));
    m = max(bx(l, vec2(0., .32), vec2(.95, .22)), max(bx(l, vec2(0., .66), vec2(.82, .24)), max(bx(l, vec2(-.95, .42), vec2(.12, .32)), bx(l, vec2(.95, .42), vec2(.12, .32))))); c = mix(c, vec4(t * (.75 + .25 * step(.54, l.y)), 1.), m); // Sofa
    float x = s > 0. ? -1.3 : 1.3; m = bx(l, vec2(x, .7), vec2(.025, .7)); c = mix(c, vec4(.2, .17, .15, 1.), m); m = step(abs(l.x - x), .3 - (l.y - 1.38) * .3) * step(1.38, l.y) * step(l.y, 1.75); c = mix(c, vec4(.9, .75, .5, 1.), m); glow += vec3(1., .66, .3) * m * on; // Stehlampe
    if (k1(k, 3.) > .62) { float w = (k1(k, 4.) - .5) * 1.6; vec2 h = p - vec2(w, 0.); m = max(step(length(h - vec2(0., 1.62)), .13), max(step(length((h - vec2(0., 1.12)) / vec2(.24, .42)), 1.), bx(h, vec2(0., .45), vec2(.16, .45)))); c = mix(c, vec4(h.y > 1.48 ? vec3(.62, .42, .32) : h.y > .8 ? mix(vec3(.75, .3, .2), vec3(.25, .42, .5), step(.5, b)) : vec3(.12, .14, .22), 1.), m); }
  }
  return c;
}
/** q: Stelle auf der Fassade, r: Blickrichtung (rechts, hoch, hinein), B: Raumgrenzen links/unten/rechts/oben, cell/lo/hi: Fensterraster */
vec3 room(vec2 q, vec3 r, vec4 B, float D, float k, float on, float office, vec3 s, vec2 cell, vec2 lo, vec2 hi){
  r += vec3(1e-5); vec2 side = vec2(r.x > 0. ? B.z : B.x, r.y > 0. ? B.w : B.y), t2 = (side - q) / r.xy; float tz = D / r.z, t = min(tz, min(t2.x, t2.y)); vec3 P = vec3(q, 0.) + r * t;
  vec2 size = B.zw - B.xy; vec2 e = P.xy - B.xy; float a = k1(k, 5.), b = k1(k, 6.); vec3 glow = vec3(0.), n;
  vec3 wall = office > .5 ? mix(vec3(.62, .64, .66), vec3(.70, .66, .58), a) : a < .3 ? vec3(.70, .60, .44) : a < .5 ? vec3(.46, .56, .52) : a < .7 ? vec3(.62, .40, .31) : vec3(.70, .68, .64), c;
  if (t == tz) { n = vec3(0., 0., -1.); c = wall; float x = e.x - size.x * (.25 + .5 * b);
    if (a * 7. - floor(a * 7.) > .5) { vec2 g = e / vec2(.33, .42), f = fract(g); float h = fract(sin(dot(floor(g * vec2(4., 1.)), vec2(12.9, 78.2)) + k * 40.) * 437.5); if (abs(x) < .9 && e.y < 2.15) c = f.y < .1 ? vec3(.3, .2, .13) : f.y < .55 + h * .35 ? mix(vec3(.45, .16, .12), mix(vec3(.12, .25, .38), vec3(.7, .6, .4), step(.6, h)), step(.35, h)) * .8 : vec3(.12, .09, .07); } // Bücherregal
    else { c = mix(c, vec3(.32, .21, .14), bx(vec2(x, e.y), vec2(0., 1.03), vec2(.45, 1.03))); float y = x > 0. ? x - 1.3 : x + 1.3; c = mix(c, vec3(.14, .11, .09), bx(vec2(y, e.y), vec2(0., 1.6), vec2(.42, .32))); c = mix(c, mix(vec3(.75, .45, .25), vec3(.25, .45, .6), clamp((e.y - 1.3) / .6 + sin(y * 9. + k * 30.) * .2, 0., 1.)), bx(vec2(y, e.y), vec2(0., 1.6), vec2(.37, .27))); } // Tür und Bild
  } else if (t == t2.x) { n = vec3(-sign(r.x), 0., 0.); c = wall * .88; }
  else if (r.y < 0.) { n = vec3(0., 1., 0.); c = office > .5 ? mix(vec3(.24, .27, .32), vec3(.36, .33, .30), b) : vec3(.42, .27, .16) * (.8 + .3 * fract(sin(floor(P.x / .22) * 41.3) * 91.7)); if (office < .5) c = mix(c, mix(vec3(.55, .16, .14), vec3(.22, .30, .42), b), step(length((vec2(e.x - size.x * .5, P.z - D * .5)) / vec2(1.3, 1.)), 1.)); } // Boden, Teppich
  else { n = vec3(0., -1., 0.); c = vec3(.78); if (office > .5) glow += vec3(1., .96, .86) * on * 1.7 * bx(vec2(fract(P.x / 2.4) * 2.4, fract(P.z / 1.9) * 1.9), vec2(1.2, .95), vec2(.62, .14)); else glow += vec3(1., .72, .4) * on * 1.6 * step(length(vec2(e.x - size.x * .5, P.z - D * .45)), .24); }
  for (float i = 0.; i < 2.; i++) { float z = D * (.72 - i * .4), u = z / r.z; if (u < t && (i < .5 || office > .5 || b > .5)) { vec2 p = q + r.xy * u; vec3 g = vec3(0.); vec4 f = stuff(vec2(p.x - (B.x + B.z) * .5, p.y - B.y), k1(k, 8. + i), office, on, size.x, g); if (f.a > .5) { c = f.rgb; glow = g; t = u; P = vec3(p, z); n = vec3(0., 0., -1.); } } }
  e = min(P.xy - B.xy, B.zw - P.xy); float d = min(P.z, D - P.z), second = e.x + e.y + d - max(e.x, max(e.y, d)) - min(e.x, min(e.y, d)), ao = 1. - .45 * exp(-max(second, 0.) * 3.2); // dunkle Ecken
  vec3 L = vec3((B.x + B.z) * .5, B.w - .35, D * .45) - P; float l2 = dot(L, L); vec3 lamp = mix(vec3(1., .70, .40), vec3(1., .93, .80), office), light = lamp * on * (.42 + 1.25 * (.35 + .65 * max(dot(n, L) / sqrt(l2), 0.)) / (1. + .22 * l2));
  light += vec3(.62, .78, 1.) * sky * exp(-P.z * .30) * .62; // Tageslicht vom Fenster her
  if (s.z > .03) { vec2 w = P.xy + s.xy * P.z / s.z; vec2 f = fract(w / cell), o = smoothstep(lo - .03, lo + .03, f) * (1. - smoothstep(hi - .03, hi + .03, f)); vec2 in2 = step(B.xy, w) * step(w, B.zw); light += sunCol * o.x * o.y * in2.x * in2.y * max(dot(n, vec3(s.xy, -s.z)), 0.) * 1.5; } // Sonnenfleck
  if (office < .5 && on < .5 && k1(k, 7.) > .86) light += vec3(.30, .48, 1.) * (.5 + .3 * sin(time * 7. + k * 50.) * sin(time * 3.1 + k * 9.)) / (1. + .2 * l2) * 1.5; // Fernseher
  return c * light * ao + glow;
}
/** Vorhang oder Storen dicht hinter der Scheibe. f: 0..1 im Fenster. Ergebnis: Farbe, Deckung */
vec4 blind(vec2 f, float k, float office, float on, vec2 size){
  float a = k1(k, 11.), b = k1(k, 12.); vec3 light = vec3(.62, .78, 1.) * sky * .55 + mix(vec3(1., .66, .34), vec3(1., .9, .74), office) * on * .42;
  if (office > .5 || a > .72) { float down = a > .45 ? b * b * .95 : 0., s = fract(f.y * size.y / .16); return vec4(vec3(.72, .70, .66) * (.62 + .38 * s) * light, step(1. - down, f.y)); }
  float w = b > .3 ? .10 + .16 * b : 0., x = min(f.x, 1. - f.x); return vec4(mix(vec3(.80, .74, .64), mix(vec3(.62, .26, .20), vec3(.30, .42, .50), step(.4, a)), step(.2, a)) * (.72 + .28 * sin(f.x * size.x * 38.)) * light, step(x, w + .015 * sin(f.y * 5. + k * 30.)));
}
`;
