# 3D model credits

All models in this folder are released into the public domain (CC0 1.0).

| File | Used for | Source | Licence |
| --- | --- | --- | --- |
| `estate.glb` | Classic estate | "Rapadura 1.6" (`street_wagon_rapadura.glb`) from *Rally Cars Low Poly 3D Models* by Kayque Rotondo, <https://github.com/kayquer/rally-cars-low-poly-3d-models> | CC0 1.0 |
| `bicycle.glb` | Bicycle | `Bicycle.fbx` from the *Public Transport Pack* by Quaternius, <https://quaternius.com>, converted to glTF and split by material for RallyParty | CC0 1.0 |

The camper van, the e-scooter, the Formula car and the riders are modelled in code
(`src/host/world/vehicles.js` and `src/host/world/car.js`).

## World kits

Each world's props are packed into one optimised GLB in `kits/` by
`tools/models/build-kits.mjs` (meshes merged and quantised, textures resized and
re-encoded as WebP, a simplified far version made for each tree). All of these models
are CC0 1.0: the Kenney packs carry Kenney's CC0 licence file, and the Quaternius
megakit's licence notice reads "CC0 1.0 Universal (CC0 1.0) Public Domain Dedication".
In the game some materials are recoloured (e.g. the twisted trees' autumn leaves are
re-tinted green to stand in for umbrella pines).

The houses, chalets, lighthouses, quays, railway, cable car and terrain are generated in
code (`src/host/world/worlds/`).

### `kits/riviera.glb` (Riviera world)

| Pack | Models | Source |
| --- | --- | --- |
| *Nature Kit* by Kenney | tree-palmbend, tree-palmdetailedtall, tree-palmtall | <https://kenney.nl/assets>, via <https://github.com/Hidencod/tge-assets> |
| *Watercraft Kit* by Kenney | boat-fishing-small, boat-row-small, boat-sail-a, boat-sail-b, boat-speed-a, boat-speed-c, boat-speed-e, boat-speed-h, boat-tug-b, ship-large, ship-ocean-liner | <https://kenney.nl/assets>, via <https://github.com/Hidencod/tge-assets> |
| *Car Kit* by Kenney | hatchback-sports, sedan, sedan-sports, suv, suv-luxury, taxi, van | <https://kenney.nl/assets>, via <https://github.com/Hidencod/tge-assets> |
| *City Kit (Commercial)* by Kenney | detail-parasol-a, detail-parasol-b | <https://kenney.nl/assets>, via <https://github.com/Hidencod/tge-assets> |
| *Stylized Nature MegaKit* by Quaternius | Bush_Common, Bush_Common_Flowers, Bush_Large, Bush_Large_Flowers, CommonTree_3, CommonTree_5, Flower_3_Group, Flower_4_Group, Grass_Wispy_Tall, Pine_2, Pine_4, Rock_Big_1, Rock_Big_2, Rock_Medium_1, Rock_Medium_2, Rock_Medium_3, TwistedTree_1, TwistedTree_2, TwistedTree_3 | <https://quaternius.com>, via <https://github.com/tilakpatell/tilakverse-assets> |

### `kits/alpine.glb` (Alpine world)

| Pack | Models | Source |
| --- | --- | --- |
| *Holiday Kit* by Kenney | bench, lantern, tree-snow-a, tree-snow-b, tree-snow-c | <https://kenney.nl/assets>, via <https://github.com/Hidencod/tge-assets> |
| *Train Kit* by Kenney | train-electric-city-a, train-electric-city-b, train-electric-city-c | <https://kenney.nl/assets>, via <https://github.com/Hidencod/tge-assets> |
| *Watercraft Kit* by Kenney | boat-fishing-small, boat-row-small, boat-sail-a, boat-sail-b | <https://kenney.nl/assets>, via <https://github.com/Hidencod/tge-assets> |
| *Nature Kit* by Kenney | campfire-stones, canoe, fence-simple, log-stack, tent-detailedopen, tent-smallopen | <https://kenney.nl/assets>, via <https://github.com/Hidencod/tge-assets> |
| *Car Kit* by Kenney | hatchback-sports, sedan, suv, van | <https://kenney.nl/assets>, via <https://github.com/Hidencod/tge-assets> |
| *Stylized Nature MegaKit* by Quaternius | Birch_1, Birch_3, Bush_Common, Bush_Common_Flowers, Flower_3_Group, Flower_4_Group, Flower_7_Group, GiantPine_1, Grass_Wheat, Grass_Wispy_Tall, Pine_1, Pine_2, Pine_3, Pine_4, Pine_5, Rock_Big_1, Rock_Big_2, Rock_Medium_1, Rock_Medium_2, Rock_Medium_3, Rock_Medium_4, TallThick_1 | <https://quaternius.com>, via <https://github.com/tilakpatell/tilakverse-assets> |

