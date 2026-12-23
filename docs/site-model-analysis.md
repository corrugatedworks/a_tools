[← README](../README.md)

# Site Model: ground shaping and analysis

Sudden jumps in the ground are first eased for the model, with no setting: the shore of a flat sea, where the grid stepped from the land's height to sea level node by node and left a wall of teeth, becomes a bank about two grid steps wide (at least 5 m) that follows the real coastline (`ATTerrain.shoreBank`), and any other step, tooth or wall, where the slope between neighbouring nodes breaks by more than 0.5 m on a fine grid (more on coarse ones), is relaxed with a ring of two nodes into the ground around it (`ATTerrain.easeJumps`). Smooth slopes, flat ground and the sea keep their heights. At Sinop (42.0188, 35.1841, 1 km, 2.5 m grid) 1.6 % of the nodes change, almost all along the shore; on a grid coarser than 5 m no node moves more than half a grid step from its measured height (the cap follows the grid step, not the size of the square), so on a 5 km square (6.25 m grid, 2.5 % of the nodes change) the edge of a 100 m sea cliff is rounded by at most about 3 m instead of being cut down by 67 m. The ground is then shaped like a site model: roads get level benches across the slope (a running mean along the centre line), mapped streams get beds that never rise downstream, and each building sits on a pad at the median ground under its footprint. On the natural ground (sea flattened to 0 m) the tool computes:

- slope (Horn), aspect, hillshade
- roughness (TRI, against the ground 10 m around), landform position (TPI against a window a tenth of the site wide, 30–150 m, sorted into Weiss's valley / lower slope / flat / mid-slope / upper slope / ridge classes) and curvature (Laplacian over 10 m)
- hydrology: priority-flood fill, D8 flow accumulation, flow lines above 2 ha, topographic wetness
- flood screening: height above the nearest drainage (HAND), where drainage is mapped water (rivers, lakes, sea) or a flow line draining at least 25 ha (or 1/16 of a large site); ground that drains out of the square first has no value
- catchments: one per stream segment between confluences, per outlet on the edge and per outlet into the sea, small ones merged downstream until each is at least 4% of the land
- sea level rise: land at or below a raised sea and connected to it (flood fill from the sea), for the IPCC AR6 WGI Table 9.9 global means against 1995–2014 (2050 and 2100: SSP1-2.6 median, SSP2-4.5 median, SSP5-8.5 upper likely) or a fixed +1 to +5 m

Sun and wind (`assets/lib/sunwind.js`):

- the sun stands where it is on 21 June, the equinox, 21 December or today at the chosen clock time (UTC+3 in Türkiye, else from the longitude), with a "Play the day" animation from sunrise to sunset; three.js shadows fall from the ground, buildings and trees; the three sun paths are drawn as arcs on a dome over the site, with hour marks
- hours of direct sun and clear-sky solar irradiation (kWh/m² a day; Meinel beam, isotropic diffuse sky, slope and orientation) on a surface model of the ground, roofs and tree crowns (5 m cells up to 1 km, 200 × 200 cells beyond), for 21 June, the equinox, 21 December or an average day of the year; shadows by marching towards the sun past the highest point
- wind: an eight-direction wind rose of last year's hourly ERA5 wind (Open-Meteo archive, only speed and direction) for summer, winter, spring and autumn or the year, and a wind exposure map: for each direction the steepest upwind horizon within 150–400 m (Winstral's Sx), sheltered cells slowing to about a third, crests gaining up to 20%, weighted by frequency × speed². A rule of thumb, not CFD, and the legend says so.

These maps go into the "Map shown .tif" GeoTIFF (values: hours, kWh/m², speed ratio), the plan SVG (as the analysis map, with the sun path diagram and the wind rose in the title block) and the 3D files (class outlines on *Analysis* sub-layers, sun paths on *Sun paths*).

These are shown as maps on the ground with legends and summarised in a site report (relief, slope classes, aspect shares, low ground near water, catchments or land lost to the sea by 2100; green and sealed shares from the land cover, evergreen share, new building since 2017 once read, deepest sea floor, landmarks with their own height, prevailing wind). The analysis colours follow the style: as drawn in Atlas and Satellite, half way to a warm grey in Clay, greys by lightness in Ink.
