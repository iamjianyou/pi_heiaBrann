# Planet maps

The planets' faces in the globe's sky (`src/modules/globe/planetFace.ts`) are painted from these maps, each equirectangular and centred on 0° longitude, scaled down to 512x256: the mirror draws no planet more than about 30 px across, and each map is kept in memory in linear light (`bodyMap.ts`), four times as much at twice the size.

| File | Source file |
| --- | --- |
| `mercury.jpg` | `2k_mercury.jpg` |
| `venus.jpg` | `2k_venus_atmosphere.jpg` (the clouds, which is what is seen) |
| `mars.jpg` | `2k_mars.jpg` |
| `jupiter.jpg` | `2k_jupiter.jpg` |
| `saturn.jpg` | `2k_saturn.jpg` |
| `saturn-ring.png` | `2k_saturn_ring_alpha.png`, unchanged: a strip from the rings' inner edge to the outer, its alpha how much light they stop |
| `uranus.jpg` | `2k_uranus.jpg` |
| `neptune.jpg` | `2k_neptune.jpg` |

Credit: [Solar System Scope](https://www.solarsystemscope.com/textures/), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); based on NASA mission data. The maps here are resized from the originals.
