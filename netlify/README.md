# Tree height proxy (Netlify)

The Site Model can give trees their measured heights from the **Meta / WRI Global Canopy Height v2** (1 m, CC BY 4.0). The tiles sit in a public AWS bucket (`dataforgood-fb-data`, `forests/v2/global/dinov3_global_chm_v2_ml3/chm/<quadkey>.tif`) that sends no CORS header, so a browser page cannot read them directly. This folder is a tiny Netlify site whose one function (`functions/chm.mjs`) passes byte ranges of those tiles through and adds the CORS header. It reads only that dataset, refuses ranges over 8 MB and stores nothing.

The proxy is optional since December 2026: without it the Site Model reads the same tiles from an open copy on Source Cooperative (`data.source.coop/tge-labs/meta-chm-v2`, with CORS). Set a proxy only if that copy stops answering; the nightly data check (`tests/sources-check.js`, id `meta-chm`) says when it does.

## Set it up (English)

1. Go to <https://app.netlify.com> and sign in (the free plan is enough: 125 000 function calls a month; one model build makes about 10–40).
2. **Add new site → Import an existing project → GitHub**. Allow Netlify to see `corrugatedworks/a_tools` and pick it.
3. On the settings page:
   - **Branch to deploy**: `main`
   - **Base directory**: `netlify`
   - **Build command**: leave empty
   - **Publish directory**: `netlify/public`
   - **Functions directory**: `netlify/functions`
   Then **Deploy**.
4. **Site configuration → Change site name**: for example `atools-chm`. The address becomes `https://atools-chm.netlify.app`.
5. Check it: open `https://atools-chm.netlify.app` (a short page about the proxy appears).
6. Tell a_tools the address. In GitHub open `assets/atools.js`, press the pencil, change `chmProxy: ''` to `chmProxy: 'https://atools-chm.netlify.app'` and commit. Once the live branch has it, every visitor gets measured tree heights.
   To try it before that, open the tool once with `?chm=` and the address, for example `https://corrugatedworks.github.io/a_tools/tools/terrain-model/?chm=https://atools-chm.netlify.app`. The page asks first, then that browser remembers it; `?chm=` with nothing after it forgets it. Only `https://` addresses are taken.
7. Other sites (a fork, a local copy) need their address in the **ALLOWED_ORIGINS** environment variable of the Netlify site (comma separated; default `https://corrugatedworks.github.io,http://localhost:8000,http://127.0.0.1:8000`; `*` allows any). Requests from any other site, or with no `Origin` header at all (scripts, hotlinks), are refused with 403, so others cannot use up the free quota through it.

## Kurulum (Türkçe)

Aralık 2026'dan beri proxy isteğe bağlıdır: Site Model aynı dosyaları Source Cooperative'teki açık kopyadan okur. Proxy
yalnız o kopya yanıt vermezse gerekir (gece çalışan veri kontrolü `meta-chm` ile haber verir).

1. <https://app.netlify.com> adresine gidip giriş yapın (ücretsiz plan yeterli).
2. **Add new site → Import an existing project → GitHub** seçin. Netlify'ın `corrugatedworks/a_tools` reposunu görmesine izin verin ve repoyu seçin.
3. Ayar sayfasında:
   - **Branch to deploy**: `main`
   - **Base directory**: `netlify`
   - **Build command**: boş bırakın
   - **Publish directory**: `netlify/public`
   - **Functions directory**: `netlify/functions`
   Sonra **Deploy** düğmesine basın.
4. **Site configuration → Change site name** ile örneğin `atools-chm` adını verin. Adres `https://atools-chm.netlify.app` olur.
5. Kontrol: `https://atools-chm.netlify.app` adresini açın; proxy'yi anlatan kısa bir sayfa görünmeli.
6. Adresi a_tools'a yazın: GitHub'da `assets/atools.js` dosyasını açın, kalem simgesine basın, `chmProxy: ''` satırını `chmProxy: 'https://atools-chm.netlify.app'` yapın ve commit edin. Canlı dal bunu aldığında herkes ölçülmüş ağaç boylarını görür.
   Önce denemek isterseniz aracı bir kez şu adresle açın: `https://corrugatedworks.github.io/a_tools/tools/terrain-model/?chm=https://atools-chm.netlify.app`. Sayfa önce sorar, onaylarsanız tarayıcı bunu hatırlar; `?chm=` (boş) ile unutturabilirsiniz. Yalnız `https://` adresleri kabul edilir. Proxy yalnız izin verilen sitelerden (`ALLOWED_ORIGINS`) gelen istekleri yanıtlar; başka sitelerden ya da `Origin` başlığı olmadan gelenleri 403 ile reddeder, böylece başkaları ücretsiz kotayı harcayamaz.

## What the tool does with it

`assets/lib/canopy.js` reads the zoom-10 quadkey tiles over the square (1 m up to 1.5 km, overviews beyond), then: every tree takes the highest canopy under its crown; trees placed by rule where the canopy is under 1.5 m are dropped; tall canopy (over 4 m) with no tree within 6 m gets one at its local top, conifer or broadleaf from the winter Sentinel-2 scene. A *Tree height* map shows the canopy, and the GeoJSON marks measured trees (`height_measured`).
