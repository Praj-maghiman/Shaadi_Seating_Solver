# Asset Credits & Licenses (`web/public/assets/`)

All external assets are stored locally in `web/public/assets/` so the application has zero runtime dependency on external CDNs.

| Asset | Local Path | Source | Author | License | Notes |
|---|---|---|---|---|---|
| `Michelle.glb` | `web/public/assets/characters/Michelle.glb` | [mrdoob/three.js examples](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf) | Three.js Contributors / Mixamo | MIT | Rigged `SkinnedMesh` + skeletal animation clips used via `GLTFLoader` & `SkeletonUtils.clone`. |
| `Xbot.glb` | `web/public/assets/characters/Xbot.glb` | [mrdoob/three.js examples](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf) | Three.js Contributors / Mixamo | MIT | Rigged `SkinnedMesh` + skeletal animation clips (`idle`, `walk`, `run`) used for rigged animation blending. |
| `royal_esplanade_1k.hdr` | `web/public/assets/lighting/royal_esplanade_1k.hdr` | [Poly Haven](https://polyhaven.com/a/royal_esplanade) | Greg Zaal | CC0 1.0 | 1K equirectangular HDR environment map for PMREM physically based reflections and lighting. |
| Procedural PBR Textures | `web/src/utils/proceduralTextures.ts` | Original (this project) | Project Authors | MIT | Deterministic offscreen HTML5 Canvas `CanvasTexture` generators (veined marble, brocade carpet, damask tablecloth, wood grain, fabric weave). |
| Web Audio Synth Ambience | `web/src/audio/WeddingAudioEngine.ts` | Original (this project) | Project Authors | MIT | Optional muted-by-default Web Audio API synthesizer for soft tanpura/drone ambience, crowd murmur, and camera shutter sound. |
