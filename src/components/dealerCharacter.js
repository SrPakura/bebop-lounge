/**
 * Crupier animado SVG inspirado en Faye Valentine (extraído de ai_studio_code.html).
 * 9 expresiones: 'default' | 'smirk' | 'happy' | 'surprised' | 'wink' | 'angry' | 'suspicious' | 'jackpot' | 'sleepy'
 * También acepta los alias de juego: 'idle' | 'dealing' | 'thinking' | 'shock' | 'sad'
 */
const MOOD_TO_EXPR = {
  idle: 'default',
  default: 'default',
  dealing: 'wink',
  wink: 'wink',
  thinking: 'suspicious',
  suspicious: 'suspicious',
  happy: 'happy',
  jackpot: 'jackpot',
  shock: 'surprised',
  surprised: 'surprised',
  sad: 'angry',
  angry: 'angry',
  smirk: 'smirk',
  sleepy: 'sleepy',
};

const DEALER_SVG = `<svg
        id="croupier-svg"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="66 96 468 456"
        role="img"
        aria-label="Crupier animado sin gorro en SVG por capas"
        data-expression="default"
      >
        <defs>
          <!-- Fondo terciopelo rojo con focos -->
          <radialGradient id="grad-spot-left" cx="14%" cy="22%" r="55%">
            <stop offset="0%" stop-color="#9c171f" stop-opacity="0.95" />
            <stop offset="55%" stop-color="#5c0b10" stop-opacity="0.45" />
            <stop offset="100%" stop-color="#140305" stop-opacity="0" />
          </radialGradient>
          <radialGradient id="grad-spot-right" cx="86%" cy="22%" r="55%">
            <stop offset="0%" stop-color="#9c171f" stop-opacity="0.95" />
            <stop offset="55%" stop-color="#5c0b10" stop-opacity="0.45" />
            <stop offset="100%" stop-color="#140305" stop-opacity="0" />
          </radialGradient>
          <linearGradient id="grad-vignette-bottom" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#070203" stop-opacity="0" />
            <stop offset="52%" stop-color="#0b0305" stop-opacity="0.18" />
            <stop offset="100%" stop-color="#060203" stop-opacity="0.94" />
          </linearGradient>

          <!-- Halo y anillos dorados -->
          <radialGradient id="grad-halo-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#ffd578" stop-opacity="0.46" />
            <stop offset="58%" stop-color="#e39d3b" stop-opacity="0.24" />
            <stop offset="82%" stop-color="#8c4e18" stop-opacity="0.1" />
            <stop offset="100%" stop-color="#4d1e0a" stop-opacity="0" />
          </radialGradient>
          <radialGradient id="grad-halo-core" cx="50%" cy="46%" r="50%">
            <stop offset="0%" stop-color="#8f5d24" stop-opacity="0.62" />
            <stop offset="68%" stop-color="#3c2110" stop-opacity="0.72" />
            <stop offset="100%" stop-color="#1f0e08" stop-opacity="0.88" />
          </radialGradient>
          <linearGradient id="grad-ring-outer" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#fff0b0" />
            <stop offset="28%" stop-color="#d49635" />
            <stop offset="55%" stop-color="#875619" />
            <stop offset="78%" stop-color="#f2c461" />
            <stop offset="100%" stop-color="#7a4c16" />
          </linearGradient>
          <linearGradient id="grad-ring-inner" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stop-color="#f6cf73" />
            <stop offset="45%" stop-color="#a87020" />
            <stop offset="75%" stop-color="#fff2bf" />
            <stop offset="100%" stop-color="#b87c24" />
          </linearGradient>

          <!-- Cuerpo / piel azul pizarra -->
          <radialGradient id="grad-body" cx="50%" cy="38%" r="58%">
            <stop offset="0%" stop-color="#303f57" />
            <stop offset="58%" stop-color="#212d3f" />
            <stop offset="100%" stop-color="#131924" />
          </radialGradient>

          <!-- Cabello morado -->
          <linearGradient id="grad-hair-back" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#392556" />
            <stop offset="100%" stop-color="#1c112b" />
          </linearGradient>
          <linearGradient id="grad-hair-crown" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#7959a8" />
            <stop offset="55%" stop-color="#53387a" />
            <stop offset="100%" stop-color="#352252" />
          </linearGradient>
          <linearGradient id="grad-hair-fringe" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#60428a" />
            <stop offset="70%" stop-color="#48306a" />
            <stop offset="100%" stop-color="#342150" />
          </linearGradient>
          <linearGradient id="grad-hair-side-l" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#6d4f99" />
            <stop offset="48%" stop-color="#4d3470" />
            <stop offset="100%" stop-color="#2b1b42" />
          </linearGradient>
          <linearGradient id="grad-hair-side-r" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#6d4f99" />
            <stop offset="48%" stop-color="#4d3470" />
            <stop offset="100%" stop-color="#2b1b42" />
          </linearGradient>

          <!-- Oro: diadema y cuello camisa -->
          <linearGradient id="grad-gold-band" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#fff0a6" />
            <stop offset="32%" stop-color="#f7c852" />
            <stop offset="76%" stop-color="#d49222" />
            <stop offset="100%" stop-color="#9e6512" />
          </linearGradient>
          <linearGradient id="grad-gold-collar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#fff2ad" />
            <stop offset="40%" stop-color="#f2c049" />
            <stop offset="100%" stop-color="#b57717" />
          </linearGradient>
          <linearGradient id="grad-gold-star" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#fff9cf" />
            <stop offset="50%" stop-color="#ffcb47" />
            <stop offset="100%" stop-color="#d48817" />
          </linearGradient>

          <!-- Bufanda roja terciopelo -->
          <linearGradient id="grad-scarf-main" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#d6424a" />
            <stop offset="48%" stop-color="#a8232d" />
            <stop offset="100%" stop-color="#691219" />
          </linearGradient>
          <linearGradient id="grad-scarf-knot" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#de4c54" />
            <stop offset="55%" stop-color="#a12029" />
            <stop offset="100%" stop-color="#5c0e14" />
          </linearGradient>

          <!-- Rubor -->
          <radialGradient id="grad-blush" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#efa552" stop-opacity="0.98" />
            <stop offset="72%" stop-color="#d9873d" stop-opacity="0.9" />
            <stop offset="100%" stop-color="#c46c2a" stop-opacity="0" />
          </radialGradient>

          <!-- Sombra facial para modo molesto -->
          <linearGradient id="grad-angry-shadow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#070512" stop-opacity="0.65" />
            <stop offset="100%" stop-color="#070512" stop-opacity="0" />
          </linearGradient>

          <!-- Filtros de brillo -->
          <filter id="glow-sparkle" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <filter id="glow-gold-soft" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <!-- Máscaras de recorte limpias -->
          <clipPath id="clip-body">
            <path d="M 300 185 C 378 185, 424 246, 426 328 C 428 398, 392 456, 300 458 C 208 456, 172 398, 174 328 C 176 246, 222 185, 300 185 Z" />
          </clipPath>

          <clipPath id="clip-crown">
            <path d="M 176 266 C 170 205, 224 146, 300 146 C 376 146, 430 205, 424 266 L 176 266 Z" />
          </clipPath>

          <clipPath id="clip-band">
            <path d="M 180 264 Q 300 146 420 264 L 414 288 Q 300 186 186 288 Z" />
          </clipPath>

          <clipPath id="clip-side-left">
            <path d="M 212 232 C 194 276, 188 334, 196 382 C 202 408, 210 424, 222 436 C 192 420, 170 398, 160 368 C 148 330, 152 274, 176 232 C 186 216, 200 206, 212 214 Z" />
          </clipPath>

          <clipPath id="clip-side-right">
            <path d="M 388 232 C 406 276, 412 334, 404 382 C 398 408, 390 424, 378 436 C 408 420, 430 398, 440 368 C 452 330, 448 274, 424 232 C 414 216, 400 206, 388 214 Z" />
          </clipPath>

          <!-- Recorte para ojo entreabierto default/smirk/angry -->
          <clipPath id="clip-eye-oval">
            <ellipse cx="0" cy="0" rx="18.5" ry="17.5" />
          </clipPath>
        </defs>

        <!-- Estilos internos para que el SVG funcione animado incluso al descargarlo solo -->
        

        <!-- Root animado -->
        <g id="svg-anim-root" class="anim-on">

          

          <!-- CAPA 2: HALO Y ANILLOS DORADOS -->
          <g id="capa-halo">
            <g id="capa-halo-respiracion">
              <circle cx="300" cy="318" r="245" fill="url(#grad-halo-glow)" />
            </g>
            <!-- Disco interior oscuro detrás del personaje -->
            <circle cx="300" cy="318" r="184" fill="url(#grad-halo-core)" />
            <!-- Anillo dorado exterior grueso -->
            <circle cx="300" cy="318" r="206" fill="none" stroke="url(#grad-ring-outer)" stroke-width="11" />
            <circle cx="300" cy="318" r="212" fill="none" stroke="#ffebae" stroke-width="1.3" opacity="0.42" />
            <!-- Surco oscuro -->
            <circle cx="300" cy="318" r="196" fill="none" stroke="#2d1709" stroke-width="3.6" opacity="0.82" />
            <!-- Anillo fino interior brillante -->
            <circle cx="300" cy="318" r="187" fill="none" stroke="url(#grad-ring-inner)" stroke-width="4.2" />

            <!-- Destellos sobre el anillo -->
            <g id="capa-destellos-halo" filter="url(#glow-sparkle)">
              <path class="sparkle-item s1" d="M 140 198 L 143 188 L 146 198 L 156 201 L 146 204 L 143 214 L 140 204 L 130 201 Z" fill="#fff7d4" />
              <path class="sparkle-item s2" d="M 455 190 L 457.5 182 L 460 190 L 468 192.5 L 460 195 L 457.5 203 L 455 195 L 447 192.5 Z" fill="#fff7d4" />
              <path class="sparkle-item s3" d="M 124 252 L 126 246 L 128 252 L 134 254 L 128 256 L 126 262 L 124 256 L 118 254 Z" fill="#ffe394" />
              <circle class="sparkle-item s4" cx="478" cy="236" r="2.6" fill="#fff5cc" />
              <circle class="sparkle-item s1" cx="113" cy="296" r="2.2" fill="#ffe28c" />
              <circle class="sparkle-item s3" cx="486" cy="288" r="2.1" fill="#ffe28c" />
            </g>
          </g>

          <!-- ===============================================================
               PERSONAJE PRINCIPAL (Con flotación idle independiente del tracking)
               =============================================================== -->
          <g id="capa-cuerpo-flotacion">

            <!-- CAPA 3: CABELLO TRASERO (ligero paralaje inverso vía JS) -->
            <g id="capa-cabello-trasero">
              <path
                d="M 184 226 C 156 266, 144 326, 148 378 C 152 422, 178 450, 218 458 L 382 458 C 422 450, 448 422, 452 378 C 456 326, 444 266, 416 226 Z"
                fill="url(#grad-hair-back)"
                stroke="#0c0812"
                stroke-width="5.2"
                stroke-linejoin="round"
              />
            </g>

            <!-- CAPA 4: CUERPO / CABEZA BASE -->
            <g id="capa-cuerpo">
              <path
                d="M 300 185 C 378 185, 424 246, 426 328 C 428 398, 392 456, 300 458 C 208 456, 172 398, 174 328 C 176 246, 222 185, 300 185 Z"
                fill="url(#grad-body)"
                stroke="#0c0f16"
                stroke-width="5.2"
              />
              <!-- Sombras interiores suaves -->
              <g clip-path="url(#clip-body)">
                <!-- Sombra proyectada por el flequillo -->
                <ellipse cx="300" cy="245" rx="128" ry="44" fill="#0d121d" opacity="0.52" />
                <!-- Sombra de enfado (solo visible en expresión angry) -->
                <rect class="expr expr-angry" x="160" y="200" width="280" height="125" fill="url(#grad-angry-shadow)" />
                <!-- Sombra suave en la parte inferior -->
                <ellipse cx="300" cy="456" rx="126" ry="44" fill="#0a0e17" opacity="0.45" />
              </g>
            </g>

            <!-- CAPA 5: ROPA — CAMISA DE CUELLO DORADO (detrás de la bufanda) -->
            <g id="capa-ropa">
              <!-- Base cuello / hombros dorados -->
              <path
                d="M 206 394 Q 254 422 300 444 Q 346 422 394 394 L 404 456 L 196 456 Z"
                fill="url(#grad-gold-collar)"
                stroke="#140c05"
                stroke-width="4.4"
                stroke-linejoin="round"
              />
              <!-- Abertura oscura del cuello en V -->
              <path
                d="M 244 410 Q 272 428 300 444 Q 328 428 356 410 L 348 400 L 300 426 L 252 400 Z"
                fill="#1a2232"
              />
              <!-- Solapa izquierda doblada -->
              <path
                d="M 206 394 C 232 408, 256 414, 272 416 L 258 430 L 298 446 L 252 452 L 210 434 Z"
                fill="url(#grad-gold-collar)"
                stroke="#180e04"
                stroke-width="3.6"
                stroke-linejoin="round"
              />
              <path d="M 214 401 C 235 412, 252 417, 265 419" fill="none" stroke="#fff7c7" stroke-width="2.6" stroke-linecap="round" opacity="0.8" />
              <!-- Solapa derecha doblada -->
              <path
                d="M 394 394 C 368 408, 344 414, 328 416 L 342 430 L 302 446 L 348 452 L 390 434 Z"
                fill="url(#grad-gold-collar)"
                stroke="#180e04"
                stroke-width="3.6"
                stroke-linejoin="round"
              />
              <path d="M 386 401 C 365 412, 348 417, 335 419" fill="none" stroke="#fff7c7" stroke-width="2.6" stroke-linecap="round" opacity="0.8" />
              <!-- Costura central y botón oscuro -->
              <line x1="300" y1="444" x2="300" y2="460" stroke="#180e04" stroke-width="3" />
              <circle cx="300" cy="451" r="4.6" fill="#2a2d36" stroke="#120b05" stroke-width="2.2" />
              <circle cx="298.8" cy="449.5" r="1.3" fill="#b4b9c7" />
            </g>

            <!-- CAPA 6: ROSTRO (Se desplaza suavemente en paralaje con el puntero) -->
            <g id="capa-rostro" clip-path="url(#clip-body)">

              <!-- SUBCAPA 6A: RUBOR / MEJILLAS -->
              <g id="capa-rubor" opacity="0.95">
                <ellipse cx="220" cy="368" rx="20" ry="11.5" transform="rotate(-14 220 368)" fill="url(#grad-blush)" />
                <ellipse cx="380" cy="368" rx="20" ry="11.5" transform="rotate(14 380 368)" fill="url(#grad-blush)" />
              </g>

              <!-- SUBCAPA 6B: OJOS (Seguimiento principal al puntero/jugador) -->
              <g id="capa-ojos">

                <!-- ===== OJO IZQUIERDO (anclado en 246, 334) ===== -->
                <g id="ojo-izq-pos" transform="translate(246, 334)">
                  <g id="capa-ojo-izq-track">
                    <g id="ojo-izq-blink">

                      <!-- DEFAULT: relajado con párpado plano superior -->
                      <g class="expr expr-default">
                        <g clip-path="url(#clip-eye-oval)">
                          <circle cx="0" cy="2" r="17" fill="#07080b" />
                          <ellipse class="pupila-izq" cx="-7" cy="0" rx="4.8" ry="3.2" fill="#ffffff" />
                          <!-- Párpado superior relajado -->
                          <path d="M -24 -22 L 24 -22 L 24 -5 Q 0 -7 -24 -5 Z" fill="#212d3f" />
                        </g>
                        <path d="M -22 -5 Q 0 -8 21 -4" fill="none" stroke="#06070a" stroke-width="5.6" stroke-linecap="round" />
                      </g>

                      <!-- SMIRK: pícara / dealer -->
                      <g class="expr expr-smirk">
                        <g clip-path="url(#clip-eye-oval)">
                          <circle cx="1" cy="2" r="16.5" fill="#07080b" />
                          <ellipse class="pupila-izq" cx="-6" cy="0" rx="4.5" ry="3" fill="#ffffff" />
                          <path d="M -24 -22 L 24 -22 L 24 -3 Q 0 -2 -24 -8 Z" fill="#212d3f" />
                        </g>
                        <path d="M -22 -8 Q 0 -3 21 -3" fill="none" stroke="#06070a" stroke-width="5.8" stroke-linecap="round" />
                      </g>

                      <!-- HAPPY: ojos curvados alegres -->
                      <g class="expr expr-happy">
                        <path d="M -18 5 Q 0 -14 18 5" fill="none" stroke="#07080b" stroke-width="6.4" stroke-linecap="round" />
                      </g>

                      <!-- SURPRISED: ojos grandes con esclera blanca -->
                      <g class="expr expr-surprised">
                        <ellipse cx="0" cy="0" rx="20" ry="22" fill="#fbfcff" stroke="#07080b" stroke-width="4.4" />
                        <g class="pupila-izq">
                          <circle cx="0" cy="0" r="10.2" fill="#080a0e" />
                          <circle cx="-3.5" cy="-3.5" r="3.4" fill="#ffffff" />
                          <circle cx="3" cy="3.8" r="1.6" fill="#ffffff" opacity="0.8" />
                        </g>
                      </g>

                      <!-- WINK: ojo izquierdo guiñando -->
                      <g class="expr expr-wink">
                        <path d="M -18 4 Q 0 -10 18 4" fill="none" stroke="#07080b" stroke-width="6.2" stroke-linecap="round" />
                        <path d="M -17 1 L -23 -3" fill="none" stroke="#07080b" stroke-width="4.2" stroke-linecap="round" />
                      </g>

                      <!-- ANGRY: entrecerrado en diagonal -->
                      <g class="expr expr-angry">
                        <g clip-path="url(#clip-eye-oval)">
                          <circle cx="0" cy="2" r="17" fill="#07080b" />
                          <circle class="pupila-izq" cx="-4" cy="2" r="3.4" fill="#ffdf9e" opacity="0.85" />
                          <path d="M -25 -24 L 25 -24 L 25 2 L -25 -12 Z" fill="#1b2434" />
                        </g>
                        <path d="M -22 -12 L 22 2" fill="none" stroke="#06070a" stroke-width="6" stroke-linecap="round" />
                      </g>

                      <!-- SUSPICIOUS: rendija horizontal estrecha -->
                      <g class="expr expr-suspicious">
                        <rect x="-20" y="-7" width="40" height="14" rx="5" fill="#dce5f2" stroke="#07080b" stroke-width="3.8" />
                        <g class="pupila-izq">
                          <circle cx="0" cy="0" r="6.8" fill="#07080b" />
                          <circle cx="-2.2" cy="-2" r="2" fill="#ffffff" />
                        </g>
                      </g>

                      <!-- JACKPOT: pupilas de diamante dorado -->
                      <g class="expr expr-jackpot">
                        <ellipse cx="0" cy="1" rx="20" ry="20" fill="#07080b" />
                        <g class="pupila-izq" filter="url(#glow-sparkle)">
                          <path d="M 0 -13 L 3.8 -3.8 L 13 0 L 3.8 3.8 L 0 13 L -3.8 3.8 L -13 0 L -3.8 -3.8 Z" fill="url(#grad-gold-star)" />
                          <circle cx="-3" cy="-3" r="2.2" fill="#fffdf2" />
                        </g>
                      </g>

                      <!-- SLEEPY: párpados muy caídos -->
                      <g class="expr expr-sleepy">
                        <path d="M -19 2 Q 0 13 19 2" fill="none" stroke="#07080b" stroke-width="5.6" stroke-linecap="round" />
                        <path d="M -12 10 Q 0 14 12 10" fill="none" stroke="#131926" stroke-width="2.4" stroke-linecap="round" opacity="0.7" />
                      </g>

                    </g>
                    <!-- Línea de parpadeo cerrado (controlada por JS) -->
                    <path id="ojo-izq-cerrado" d="M -19 2 Q 0 7 19 2" fill="none" stroke="#06070a" stroke-width="5.4" stroke-linecap="round" opacity="0" />
                  </g>
                </g>

                <!-- ===== OJO DERECHO (anclado en 354, 334) ===== -->
                <g id="ojo-der-pos" transform="translate(354, 334)">
                  <g id="capa-ojo-der-track">
                    <g id="ojo-der-blink">

                      <!-- DEFAULT -->
                      <g class="expr expr-default">
                        <g clip-path="url(#clip-eye-oval)">
                          <circle cx="0" cy="2" r="17" fill="#07080b" />
                          <ellipse class="pupila-der" cx="-7" cy="0" rx="4.8" ry="3.2" fill="#ffffff" />
                          <path d="M -24 -22 L 24 -22 L 24 -5 Q 0 -7 -24 -5 Z" fill="#212d3f" />
                        </g>
                        <path d="M -21 -4 Q 0 -8 22 -5" fill="none" stroke="#06070a" stroke-width="5.6" stroke-linecap="round" />
                      </g>

                      <!-- SMIRK -->
                      <g class="expr expr-smirk">
                        <g clip-path="url(#clip-eye-oval)">
                          <circle cx="-1" cy="2" r="16.5" fill="#07080b" />
                          <ellipse class="pupila-der" cx="-6" cy="0" rx="4.5" ry="3" fill="#ffffff" />
                          <path d="M -24 -22 L 24 -22 L 24 -8 Q 0 -4 -24 -3 Z" fill="#212d3f" />
                        </g>
                        <path d="M -21 -3 Q 0 -4 22 -7" fill="none" stroke="#06070a" stroke-width="5.8" stroke-linecap="round" />
                      </g>

                      <!-- HAPPY -->
                      <g class="expr expr-happy">
                        <path d="M -18 5 Q 0 -14 18 5" fill="none" stroke="#07080b" stroke-width="6.4" stroke-linecap="round" />
                      </g>

                      <!-- SURPRISED -->
                      <g class="expr expr-surprised">
                        <ellipse cx="0" cy="0" rx="20" ry="22" fill="#fbfcff" stroke="#07080b" stroke-width="4.4" />
                        <g class="pupila-der">
                          <circle cx="0" cy="0" r="10.2" fill="#080a0e" />
                          <circle cx="-3.5" cy="-3.5" r="3.4" fill="#ffffff" />
                          <circle cx="3" cy="3.8" r="1.6" fill="#ffffff" opacity="0.8" />
                        </g>
                      </g>

                      <!-- WINK (ojo derecho abierto siguiendo al puntero) -->
                      <g class="expr expr-wink">
                        <ellipse cx="0" cy="1" rx="18" ry="18.5" fill="#07080b" />
                        <g class="pupila-der">
                          <ellipse cx="-6.5" cy="-5.5" rx="5" ry="4" fill="#ffffff" />
                          <circle cx="6.5" cy="7" r="2.2" fill="#ffffff" opacity="0.85" />
                        </g>
                      </g>

                      <!-- ANGRY -->
                      <g class="expr expr-angry">
                        <g clip-path="url(#clip-eye-oval)">
                          <circle cx="0" cy="2" r="17" fill="#07080b" />
                          <circle class="pupila-der" cx="-4" cy="2" r="3.4" fill="#ffdf9e" opacity="0.85" />
                          <path d="M -25 -24 L 25 -24 L 25 -12 L -25 2 Z" fill="#1b2434" />
                        </g>
                        <path d="M -22 2 L 22 -12" fill="none" stroke="#06070a" stroke-width="6" stroke-linecap="round" />
                      </g>

                      <!-- SUSPICIOUS -->
                      <g class="expr expr-suspicious">
                        <rect x="-20" y="-7" width="40" height="14" rx="5" fill="#dce5f2" stroke="#07080b" stroke-width="3.8" />
                        <g class="pupila-der">
                          <circle cx="0" cy="0" r="6.8" fill="#07080b" />
                          <circle cx="-2.2" cy="-2" r="2" fill="#ffffff" />
                        </g>
                      </g>

                      <!-- JACKPOT -->
                      <g class="expr expr-jackpot">
                        <ellipse cx="0" cy="1" rx="20" ry="20" fill="#07080b" />
                        <g class="pupila-der" filter="url(#glow-sparkle)">
                          <path d="M 0 -13 L 3.8 -3.8 L 13 0 L 3.8 3.8 L 0 13 L -3.8 3.8 L -13 0 L -3.8 -3.8 Z" fill="url(#grad-gold-star)" />
                          <circle cx="-3" cy="-3" r="2.2" fill="#fffdf2" />
                        </g>
                      </g>

                      <!-- SLEEPY -->
                      <g class="expr expr-sleepy">
                        <path d="M -19 2 Q 0 13 19 2" fill="none" stroke="#07080b" stroke-width="5.6" stroke-linecap="round" />
                        <path d="M -12 10 Q 0 14 12 10" fill="none" stroke="#131926" stroke-width="2.4" stroke-linecap="round" opacity="0.7" />
                      </g>

                    </g>
                    <path id="ojo-der-cerrado" d="M -19 2 Q 0 7 19 2" fill="none" stroke="#06070a" stroke-width="5.4" stroke-linecap="round" opacity="0" />
                  </g>
                </g>
              </g>

              <!-- SUBCAPA 6C: CEJAS -->
              <g id="capa-cejas" fill="none" stroke="#07080b" stroke-width="4.8" stroke-linecap="round">
                <!-- Default -->
                <g class="expr expr-default">
                  <path d="M 229 302 Q 246 294 264 300" />
                  <path d="M 336 300 Q 354 294 371 302" />
                </g>
                <!-- Smirk -->
                <g class="expr expr-smirk">
                  <path d="M 228 304 Q 246 301 264 304" />
                  <path d="M 336 294 Q 356 283 374 294" />
                </g>
                <!-- Happy -->
                <g class="expr expr-happy">
                  <path d="M 229 294 Q 246 282 263 292" />
                  <path d="M 337 292 Q 354 282 371 294" />
                </g>
                <!-- Surprised -->
                <g class="expr expr-surprised">
                  <path d="M 226 287 Q 246 271 265 283" />
                  <path d="M 335 283 Q 354 271 374 287" />
                </g>
                <!-- Wink -->
                <g class="expr expr-wink">
                  <path d="M 229 304 Q 246 298 263 302" />
                  <path d="M 336 291 Q 355 281 373 292" />
                </g>
                <!-- Angry -->
                <g class="expr expr-angry">
                  <path d="M 228 294 L 266 308" stroke-width="5.6" />
                  <path d="M 372 294 L 334 308" stroke-width="5.6" />
                </g>
                <!-- Suspicious -->
                <g class="expr expr-suspicious">
                  <path d="M 228 313 L 265 313" stroke-width="5.2" />
                  <path d="M 335 294 Q 355 281 374 294" stroke-width="5.0" />
                </g>
                <!-- Jackpot -->
                <g class="expr expr-jackpot">
                  <path d="M 227 289 Q 246 275 264 287" />
                  <path d="M 336 287 Q 354 275 373 289" />
                </g>
                <!-- Sleepy -->
                <g class="expr expr-sleepy">
                  <path d="M 229 308 Q 246 312 263 306" />
                  <path d="M 337 306 Q 354 312 371 308" />
                </g>
              </g>

              <!-- SUBCAPA 6D: BOCA (anclada en 300, 370) -->
              <g id="capa-boca" transform="translate(300, 370)">
                <!-- Default -->
                <path class="expr expr-default" d="M -18 -2 Q 0 11 18 -2" fill="none" stroke="#07080b" stroke-width="5.2" stroke-linecap="round" />

                <!-- Smirk -->
                <g class="expr expr-smirk">
                  <path d="M -16 3 Q 4 10 22 -6" fill="none" stroke="#07080b" stroke-width="5.2" stroke-linecap="round" />
                  <path d="M 19 -9 L 25 -4" fill="none" stroke="#07080b" stroke-width="3.2" stroke-linecap="round" />
                </g>

                <!-- Happy -->
                <g class="expr expr-happy">
                  <path d="M -21 -4 Q 0 -1 21 -4 C 19 20 -19 20 -21 -4 Z" fill="#6b1b28" stroke="#07080b" stroke-width="4.2" stroke-linejoin="round" />
                  <path d="M -12 8 Q 0 1 12 8 Q 0 17 -12 8 Z" fill="#e67382" />
                </g>

                <!-- Surprised -->
                <g class="expr expr-surprised">
                  <ellipse cx="0" cy="4" rx="9.5" ry="12.5" fill="#5a1824" stroke="#07080b" stroke-width="4.2" />
                  <ellipse cx="0" cy="10" rx="5.5" ry="3.8" fill="#d96a78" />
                </g>

                <!-- Wink -->
                <g class="expr expr-wink">
                  <path d="M -19 -2 Q -9 9 0 -1 Q 9 9 19 -2" fill="none" stroke="#07080b" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round" />
                  <path d="M -5 5 Q 0 15 8 5" fill="#e67382" stroke="#07080b" stroke-width="3.4" stroke-linejoin="round" />
                </g>

                <!-- Angry -->
                <g class="expr expr-angry">
                  <path d="M -17 8 Q 0 -5 17 8" fill="none" stroke="#07080b" stroke-width="5" stroke-linecap="round" />
                </g>

                <!-- Suspicious -->
                <g class="expr expr-suspicious">
                  <path d="M -17 2 Q -7 -1 0 3 T 17 -1" fill="none" stroke="#07080b" stroke-width="4.8" stroke-linecap="round" />
                </g>

                <!-- Jackpot -->
                <g class="expr expr-jackpot">
                  <path d="M -23 -5 Q 0 0 23 -5 C 21 22 -21 22 -23 -5 Z" fill="#6b1b28" stroke="#07080b" stroke-width="4.2" stroke-linejoin="round" />
                  <path d="M -17 -2 Q 0 2 17 -2 L 15 4 Q 0 7 -15 4 Z" fill="#fffdf6" />
                  <path d="M -11 10 Q 0 4 11 10 Q 0 19 -11 10 Z" fill="#eb7584" />
                </g>

                <!-- Sleepy -->
                <g class="expr expr-sleepy">
                  <ellipse cx="0" cy="3" rx="6.2" ry="7.4" fill="#4f1822" stroke="#07080b" stroke-width="3.8" />
                </g>
              </g>
            </g>

            <!-- CAPA 7: BUFANDA / PAÑUELO ROJO -->
            <g id="capa-bufanda">
              <!-- Fondo interior trasero de la bufanda -->
              <path
                d="M 176 408 C 204 446, 250 470, 300 472 C 350 470, 396 446, 424 408 L 414 434 C 380 462, 342 478, 300 480 C 258 478, 220 462, 186 434 Z"
                fill="#590e15"
                stroke="#140709"
                stroke-width="3"
              />
              <!-- Colas colgantes (animación de vaivén suave) -->
              <g id="capa-bufanda-colas">
                <!-- Cola izquierda -->
                <path
                  d="M 294 472 C 278 486, 268 506, 264 526 C 282 518, 294 504, 302 482 Z"
                  fill="url(#grad-scarf-main)"
                  stroke="#180608"
                  stroke-width="4"
                  stroke-linejoin="round"
                />
                <path d="M 289 484 Q 279 500 273 513" fill="none" stroke="#5e0f16" stroke-width="2.6" stroke-linecap="round" />
                <!-- Cola derecha -->
                <path
                  d="M 306 472 C 322 486, 333 506, 338 525 C 320 518, 308 504, 298 482 Z"
                  fill="url(#grad-scarf-main)"
                  stroke="#180608"
                  stroke-width="4"
                  stroke-linejoin="round"
                />
                <path d="M 311 484 Q 321 500 328 512" fill="none" stroke="#5e0f16" stroke-width="2.6" stroke-linecap="round" />
              </g>

              <!-- Pliegue principal izquierdo -->
              <path
                d="M 176 402 C 168 418, 174 446, 200 466 C 228 484, 264 492, 294 480 L 296 462 C 258 456, 224 440, 198 412 C 190 404, 180 396, 176 402 Z"
                fill="url(#grad-scarf-main)"
                stroke="#180608"
                stroke-width="4.4"
                stroke-linejoin="round"
              />
              <!-- Pliegues y brillos izquierda -->
              <path d="M 186 422 C 210 448, 246 464, 286 470" fill="none" stroke="#631119" stroke-width="3" stroke-linecap="round" />
              <path d="M 192 442 C 216 464, 250 476, 284 477" fill="none" stroke="#631119" stroke-width="2.6" stroke-linecap="round" />
              <path d="M 184 414 C 204 434, 232 450, 272 459" fill="none" stroke="#eb676e" stroke-width="2.2" stroke-linecap="round" opacity="0.6" />

              <!-- Pliegue principal derecho -->
              <path
                d="M 424 402 C 432 418, 426 446, 400 466 C 372 484, 336 492, 306 480 L 304 462 C 342 456, 376 440, 402 412 C 410 404, 420 396, 424 402 Z"
                fill="url(#grad-scarf-main)"
                stroke="#180608"
                stroke-width="4.4"
                stroke-linejoin="round"
              />
              <!-- Pliegues y brillos derecha -->
              <path d="M 414 422 C 390 448, 354 464, 314 470" fill="none" stroke="#631119" stroke-width="3" stroke-linecap="round" />
              <path d="M 408 442 C 384 464, 350 476, 316 477" fill="none" stroke="#631119" stroke-width="2.6" stroke-linecap="round" />
              <path d="M 416 414 C 396 434, 368 450, 328 459" fill="none" stroke="#eb676e" stroke-width="2.2" stroke-linecap="round" opacity="0.6" />

              <!-- Nudo central -->
              <path
                d="M 284 465 C 284 456, 316 456, 316 465 C 318 478, 310 486, 300 486 C 290 486, 282 478, 284 465 Z"
                fill="url(#grad-scarf-knot)"
                stroke="#180608"
                stroke-width="4.2"
              />
              <path d="M 291 466 Q 300 462 309 466" fill="none" stroke="#f07279" stroke-width="2.6" stroke-linecap="round" opacity="0.7" />
              <path d="M 293 478 Q 300 474 307 478" fill="none" stroke="#590d14" stroke-width="2.2" stroke-linecap="round" />
            </g>

            <!-- CAPA 8: CABELLO FRONTAL (Coronilla sin gorro, diadema dorada, flequillo) -->
            <g id="capa-cabello-frontal">

              <!-- Coronilla superior (reemplaza el gorro con volumen natural) -->
              <g id="capa-coronilla">
                <path
                  d="M 176 266 C 170 205, 224 146, 300 146 C 376 146, 430 205, 424 266 L 176 266 Z"
                  fill="url(#grad-hair-crown)"
                  stroke="#0e0916"
                  stroke-width="5.2"
                  stroke-linejoin="round"
                />
                <g clip-path="url(#clip-crown)">
                  <!-- Brillo zigzag anime continuo a juego con los mechones -->
                  <path
                    d="M 172 208 L 198 184 L 210 196 L 236 170 L 254 186 L 278 160 L 292 174 L 300 164 L 308 174 L 322 160 L 346 186 L 364 170 L 390 196 L 402 184 L 428 208 L 422 225 L 398 202 L 386 214 L 360 188 L 342 204 L 320 180 L 308 192 L 300 182 L 292 192 L 280 180 L 258 204 L 240 188 L 214 214 L 202 202 L 178 225 Z"
                    fill="#9578c9"
                    opacity="0.72"
                  />
                  <!-- Sombra fina sobre la diadema -->
                  <path d="M 174 262 Q 300 146 426 262" fill="none" stroke="#1e1130" stroke-width="10" opacity="0.55" />
                  <!-- Línea sutil superior de brillo -->
                  <path d="M 244 162 Q 300 148 356 162" fill="none" stroke="#bba2e6" stroke-width="3" stroke-linecap="round" opacity="0.65" />
                  <!-- Pequeña raya/división sutil central -->
                  <path d="M 300 146 Q 297 166 293 184" fill="none" stroke="#2c1b45" stroke-width="2.4" stroke-linecap="round" opacity="0.5" />
                </g>
              </g>

              <!-- Flequillo morado en picos -->
              <g id="capa-flequillo">
                <path
                  d="M 192 270 Q 300 182 408 270 L 408 300 L 398 286 L 390 296 L 378 276 L 368 288 L 354 268 L 344 282 L 330 262 L 320 274 L 310 258 L 300 280 L 290 258 L 280 274 L 270 262 L 256 282 L 246 268 L 232 288 L 222 276 L 210 296 L 202 286 L 192 300 Z"
                  fill="url(#grad-hair-fringe)"
                  stroke="#0e0916"
                  stroke-width="3.8"
                  stroke-linejoin="round"
                />
                <!-- Toques de luz vertical sobre el flequillo -->
                <path d="M 254 252 L 256 268 M 280 242 L 282 260 M 320 242 L 318 260 M 346 252 L 344 268" stroke="#8b6dc2" stroke-width="3" stroke-linecap="round" opacity="0.55" />
              </g>

              <!-- Diadema dorada -->
              <g id="capa-diadema">
                <path
                  d="M 180 264 Q 300 146 420 264 L 414 288 Q 300 186 186 288 Z"
                  fill="url(#grad-gold-band)"
                  stroke="#120a04"
                  stroke-width="4.4"
                  stroke-linejoin="round"
                />
                <g clip-path="url(#clip-band)">
                  <!-- Brillo especular superior -->
                  <path d="M 192 255 Q 300 160 408 255" fill="none" stroke="#fff7c9" stroke-width="4.8" stroke-linecap="round" opacity="0.72" />
                  <!-- Sombra cálida inferior -->
                  <path d="M 184 284 Q 300 184 416 284" fill="none" stroke="#8f580e" stroke-width="5.5" opacity="0.5" />
                </g>
              </g>
            </g>

            <!-- CAPA 9: MECHONES LATERALES (Por encima de la diadema, rubor y borde de bufanda) -->
            <g id="capa-cabello-laterales">

              <!-- Mechón lateral izquierdo -->
              <g id="mechón-izq-sway">
                <!-- Púa trasera sutil -->
                <path
                  d="M 164 380 C 170 402, 182 420, 200 434 C 186 410, 176 392, 174 374 Z"
                  fill="#2c1b45"
                  stroke="#0e0916"
                  stroke-width="3.6"
                  stroke-linejoin="round"
                />
                <!-- Mechón principal izquierdo -->
                <path
                  d="M 212 232 C 194 276, 188 334, 196 382 C 202 408, 210 424, 222 436 C 192 420, 170 398, 160 368 C 148 330, 152 274, 176 232 C 186 216, 200 206, 212 214 Z"
                  fill="url(#grad-hair-side-l)"
                  stroke="#0e0916"
                  stroke-width="5"
                  stroke-linejoin="round"
                />
                <g clip-path="url(#clip-side-left)">
                  <!-- Highlight zigzag característico -->
                  <path
                    d="M 148 286 L 164 272 L 168 286 L 182 270 L 186 286 L 204 272 L 200 296 L 186 288 L 178 304 L 166 288 L 158 304 L 148 296 Z"
                    fill="#9578c9"
                    opacity="0.78"
                  />
                  <!-- Líneas internas de hebras -->
                  <path d="M 176 236 C 162 288, 164 352, 186 408" fill="none" stroke="#28183d" stroke-width="2.8" stroke-linecap="round" opacity="0.7" />
                  <path d="M 188 242 C 178 296, 180 356, 206 420" fill="none" stroke="#241538" stroke-width="2.4" stroke-linecap="round" opacity="0.65" />
                  <!-- Brillo lateral exterior fino -->
                  <path d="M 164 248 C 154 278, 153 312, 158 340" fill="none" stroke="#b095df" stroke-width="2.6" stroke-linecap="round" opacity="0.55" />
                </g>
                <!-- Pelito fino que roza el rubor izquierdo -->
                <path
                  d="M 192 346 C 194 359, 200 369, 211 375 C 202 363, 198 352, 198 340 Z"
                  fill="#402961"
                  stroke="#0e0916"
                  stroke-width="2.2"
                  stroke-linejoin="round"
                />
              </g>

              <!-- Mechón lateral derecho -->
              <g id="mechón-der-sway">
                <!-- Púa trasera sutil -->
                <path
                  d="M 436 380 C 430 402, 418 420, 400 434 C 414 410, 424 392, 426 374 Z"
                  fill="#2c1b45"
                  stroke="#0e0916"
                  stroke-width="3.6"
                  stroke-linejoin="round"
                />
                <!-- Mechón principal derecho -->
                <path
                  d="M 388 232 C 406 276, 412 334, 404 382 C 398 408, 390 424, 378 436 C 408 420, 430 398, 440 368 C 452 330, 448 274, 424 232 C 414 216, 400 206, 388 214 Z"
                  fill="url(#grad-hair-side-r)"
                  stroke="#0e0916"
                  stroke-width="5"
                  stroke-linejoin="round"
                />
                <g clip-path="url(#clip-side-right)">
                  <path
                    d="M 452 286 L 436 272 L 432 286 L 418 270 L 414 286 L 396 272 L 400 296 L 414 288 L 422 304 L 434 288 L 442 304 L 452 296 Z"
                    fill="#9578c9"
                    opacity="0.78"
                  />
                  <path d="M 424 236 C 438 288, 436 352, 414 408" fill="none" stroke="#28183d" stroke-width="2.8" stroke-linecap="round" opacity="0.7" />
                  <path d="M 412 242 C 422 296, 420 356, 394 420" fill="none" stroke="#241538" stroke-width="2.4" stroke-linecap="round" opacity="0.65" />
                  <path d="M 436 248 C 446 278, 447 312, 442 340" fill="none" stroke="#b095df" stroke-width="2.6" stroke-linecap="round" opacity="0.55" />
                </g>
                <!-- Pelito fino que roza el rubor derecho -->
                <path
                  d="M 408 346 C 406 359, 400 369, 389 375 C 398 363, 402 352, 402 340 Z"
                  fill="#402961"
                  stroke="#0e0916"
                  stroke-width="2.2"
                  stroke-linejoin="round"
                />
              </g>
            </g>

            <!-- CAPA 10: EFECTOS DE EXPRESIÓN (FX) -->
            <g id="capa-fx">
              <!-- Destello guiño -->
              <g class="expr expr-wink fx-float" filter="url(#glow-sparkle)">
                <path d="M 192 294 L 196 280 L 200 294 L 214 298 L 200 302 L 196 316 L 192 302 L 178 298 Z" fill="#ffe68a" />
                <circle cx="176" cy="320" r="3.5" fill="#fff7d1" />
              </g>

              <!-- Vena de enojo anime -->
              <g class="expr expr-angry fx-pulse" transform="translate(384, 240)">
                <path d="M -12 -4 Q -4 -4 -4 -12 M 12 -4 Q 4 -4 4 -12 M -12 4 Q -4 4 -4 12 M 12 4 Q 4 4 4 12"
                  fill="none" stroke="#e33642" stroke-width="4.4" stroke-linecap="round" />
              </g>

              <!-- Líneas de sorpresa -->
              <g class="expr expr-surprised fx-pulse">
                <path d="M 176 226 L 154 206 M 164 252 L 138 244 M 424 226 L 446 206 M 436 252 L 462 244"
                  stroke="#ffe18c" stroke-width="4.4" stroke-linecap="round" />
              </g>

              <!-- Signo de interrogación (sospecha) -->
              <g class="expr expr-suspicious fx-float" transform="translate(422, 232)">
                <text x="0" y="0" font-family="system-ui, sans-serif" font-weight="900" font-size="42" fill="#f7c852" stroke="#180d03" stroke-width="3" paint-order="stroke">?</text>
              </g>

              <!-- Ráfaga dorada Jackpot -->
              <g class="expr expr-jackpot" filter="url(#glow-gold-soft)">
                <path class="sparkle-item s1" d="M 184 268 L 189 252 L 194 268 L 210 273 L 194 278 L 189 294 L 184 278 L 168 273 Z" fill="#ffe891" />
                <path class="sparkle-item s2" d="M 416 266 L 421 250 L 426 266 L 442 271 L 426 276 L 421 292 L 416 276 L 400 271 Z" fill="#ffe891" />
                <path class="sparkle-item s3" d="M 300 130 L 304 118 L 308 130 L 320 134 L 308 138 L 304 150 L 300 138 L 288 134 Z" fill="#fff5c9" />
              </g>

              <!-- Zzz (sueño) -->
              <g class="expr expr-sleepy" font-family="system-ui, sans-serif" font-weight="800" fill="#cbb4f5" stroke="#160d26" stroke-width="2" paint-order="stroke">
                <text class="zzz-1" x="394" y="256" font-size="24">Z</text>
                <text class="zzz-2" x="412" y="232" font-size="30">z</text>
              </g>
            </g>

          </g> <!-- /#capa-cuerpo-flotacion -->
        </g>
      </svg>`;

export function createDealerCharacter(mountEl, stageEl) {
  mountEl.innerHTML = `<div class="faye-crupier">${DEALER_SVG}</div>`;

  const svgEl = mountEl.querySelector('#croupier-svg');
  const faceLayer = mountEl.querySelector('#capa-rostro');
  const eyeLeftTrack = mountEl.querySelector('#capa-ojo-izq-track');
  const eyeRightTrack = mountEl.querySelector('#capa-ojo-der-track');
  const backHairLayer = mountEl.querySelector('#capa-cabello-trasero');
  const frontHairLayer = mountEl.querySelector('#capa-cabello-frontal');
  const sideHairLayer = mountEl.querySelector('#capa-cabello-laterales');
  const eyeLeftBlink = mountEl.querySelector('#ojo-izq-blink');
  const eyeRightBlink = mountEl.querySelector('#ojo-der-blink');
  const eyeLeftClosed = mountEl.querySelector('#ojo-izq-cerrado');
  const eyeRightClosed = mountEl.querySelector('#ojo-der-cerrado');
  const pupilsLeft = mountEl.querySelectorAll('.pupila-izq');
  const pupilsRight = mountEl.querySelectorAll('.pupila-der');

  let currentExpr = 'default';
  let moodResetTimer = null;
  let isBlinking = false;
  let blinkTimer = null;
  let idleGlanceTimer = null;
  let rafId = null;
  let destroyed = false;

  const target = { x: 0, y: 0 };
  const current = { x: 0, y: 0 };
  let lockUntil = 0;
  let lastPointerTs = performance.now();
  let lastFrame = performance.now();

  function setExpr(exprOrMood, revertAfterMs = 0) {
    if (destroyed) return;
    if (moodResetTimer) {
      clearTimeout(moodResetTimer);
      moodResetTimer = null;
    }
    const expr = MOOD_TO_EXPR[exprOrMood] || 'default';
    currentExpr = expr;
    svgEl.setAttribute('data-expression', expr);
    if (revertAfterMs > 0) {
      moodResetTimer = setTimeout(() => {
        if (!destroyed) {
          currentExpr = 'default';
          svgEl.setAttribute('data-expression', 'default');
        }
      }, revertAfterMs);
    }
  }

  function triggerBlink(allowDouble = false) {
    if (destroyed || isBlinking) return;
    if (currentExpr === 'happy' || currentExpr === 'sleepy') return;

    isBlinking = true;
    const blinkLeft = currentExpr !== 'wink';
    if (blinkLeft) {
      eyeLeftBlink.style.transform = 'scaleY(0.06)';
      eyeLeftClosed.setAttribute('opacity', '1');
    }
    eyeRightBlink.style.transform = 'scaleY(0.06)';
    eyeRightClosed.setAttribute('opacity', '1');

    setTimeout(() => {
      if (destroyed) return;
      eyeLeftBlink.style.transform = 'scaleY(1)';
      eyeRightBlink.style.transform = 'scaleY(1)';
      eyeLeftClosed.setAttribute('opacity', '0');
      eyeRightClosed.setAttribute('opacity', '0');
      isBlinking = false;

      if (allowDouble && Math.random() < 0.22) {
        setTimeout(() => triggerBlink(false), 170);
      }
    }, 125);
  }

  function scheduleAutoBlink() {
    if (destroyed) return;
    const delay = 2500 + Math.random() * 3400;
    blinkTimer = setTimeout(() => {
      triggerBlink(true);
      scheduleAutoBlink();
    }, delay);
  }

  function scheduleIdleGlance() {
    if (destroyed) return;
    const delay = 2800 + Math.random() * 3200;
    idleGlanceTimer = setTimeout(() => {
      if (destroyed) return;
      const now = performance.now();
      if (now > lockUntil && now - lastPointerTs > 2600 && currentExpr === 'default') {
        target.x = (Math.random() - 0.5) * 1.4;
        target.y = Math.random() * 0.65 - 0.12;
      }
      scheduleIdleGlance();
    }, delay);
  }

  function onPointerMove(e) {
    if (destroyed) return;
    lastPointerTs = performance.now();
    if (lastPointerTs < lockUntil) return;
    const rect = svgEl.getBoundingClientRect();
    if (!rect.width) return;
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.55;
    const radius = Math.max(rect.width * 1.4, 240);
    let nx = (e.clientX - cx) / radius;
    let ny = (e.clientY - cy) / radius;
    const dist = Math.hypot(nx, ny);
    if (dist > 1) {
      nx /= dist;
      ny /= dist;
    }
    target.x = nx;
    target.y = ny;
  }

  function animate(now) {
    if (destroyed) return;
    const dt = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;

    const ease = 1 - Math.exp(-10 * dt);
    current.x += (target.x - current.x) * ease;
    current.y += (target.y - current.y) * ease;

    const gx = current.x;
    const gy = current.y;

    const eyeX = (gx * 8.5).toFixed(2);
    const eyeY = (gy * 6.0).toFixed(2);
    eyeLeftTrack.setAttribute('transform', `translate(${eyeX}, ${eyeY})`);
    eyeRightTrack.setAttribute('transform', `translate(${eyeX}, ${eyeY})`);

    const pupX = (gx * 5.2).toFixed(2);
    const pupY = (gy * 3.8).toFixed(2);
    const isSmallPupilMode =
      currentExpr === 'surprised' ||
      currentExpr === 'suspicious' ||
      currentExpr === 'jackpot' ||
      currentExpr === 'wink';
    const pTx = isSmallPupilMode
      ? `translate(${pupX}, ${pupY})`
      : `translate(${(gx * 2.2).toFixed(2)}, ${(gy * 1.6).toFixed(2)})`;

    pupilsLeft.forEach((p) => p.setAttribute('transform', pTx));
    pupilsRight.forEach((p) => p.setAttribute('transform', pTx));

    faceLayer.setAttribute('transform', `translate(${(gx * 4.5).toFixed(2)}, ${(gy * 3.2).toFixed(2)})`);
    frontHairLayer.setAttribute('transform', `translate(${(gx * 2.0).toFixed(2)}, ${(gy * 1.2).toFixed(2)})`);
    sideHairLayer.setAttribute('transform', `translate(${(gx * 1.6).toFixed(2)}, ${(gy * 0.8).toFixed(2)})`);
    backHairLayer.setAttribute('transform', `translate(${(-gx * 2.2).toFixed(2)}, ${(-gy * 1.2).toFixed(2)})`);

    rafId = requestAnimationFrame(animate);
  }

  const listenerTarget = stageEl || window;
  listenerTarget.addEventListener('pointermove', onPointerMove, { passive: true });
  rafId = requestAnimationFrame(animate);
  scheduleAutoBlink();
  scheduleIdleGlance();

  return {
    setMood: setExpr,
    lookAt(nx, ny, holdMs = 1800) {
      if (destroyed) return;
      target.x = Math.max(-1, Math.min(1, nx));
      target.y = Math.max(-1, Math.min(1, ny));
      lockUntil = performance.now() + holdMs;
    },
    triggerBlink: () => triggerBlink(false),
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (blinkTimer) clearTimeout(blinkTimer);
      if (idleGlanceTimer) clearTimeout(idleGlanceTimer);
      if (moodResetTimer) clearTimeout(moodResetTimer);
      listenerTarget.removeEventListener('pointermove', onPointerMove);
    },
  };
}
