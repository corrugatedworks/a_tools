# Site Model: Ar-Ge raporu

Bu belge Site Model'in (ve onun kullandığı ortak katmanın) nasıl geliştirileceğine dair çalışma rehberidir. Notlar
buraya eklenecek. Kararlar verildikçe maddeler özel devir notuna (repo dışında) taşınacak.

- Tarih: 14 Aralık 2026
- Kapsam: ürün, açık veri, mimari, UI/UX, yol haritası
- Dayanak: devir notu, `README.md`, kod (`tools/terrain-model/`, `assets/lib/`), canlı sitede Çanakkale 1 km denemesi,
  29 veri uç noktasının **canlı CORS testi** (14.12.2026, Origin `https://corrugatedworks.github.io`, Range isteğiyle).

---

## 0. Özet: ilk 11 öneri

| # | Öneri | Etki | Emek |
|---|---|---|---|
| 1 | **Veri kaynağı kaydı (registry)** + gece çalışan CORS/sağlık testi (GitHub Actions). `sources.html`, künye ve legend'lar bu kayıttan üretilsin | Yüksek | S |
| 2 | **Paylaşılabilir bağlantı**: site, boyut, katman ve kamera URL'de (`#lat,lng,1km,slope,cam…`). Sunucu gerekmiyor; hoca öğrencilere tek link atar | Yüksek | S |
| 3 | **Kurulumdan sonra sol panel ince bir şeride insin**, sonuç kartı katlanabilsin. 1280 px genişlikte kart görünümün yarısını kaplıyor ve Reset düğmesini örtüyor | Yüksek | S |
| 4 | **Amaç ön ayarları**: "Lazer maket", "Rhino bağlamı", "Analiz paftası", "3B baskı". 40'tan fazla ayar tek seçimle kurulur | Yüksek | M |
| 5 | **Aşamalı yükleme ve Web Worker'lar**: zemin gelince model görünsün, bina ve analizler arkadan gelsin. Hidroloji ve güneş hesabı worker'a taşınsın. 1 km Çanakkale modeli şu an yaklaşık 50–60 sn sürüyor; bu sürede "Building model" ilerleme kartı görünüyor ama model ancak sonunda geliyor | Yüksek | M |
| 6 | **GHS-BUILT-C (10 m)**: konut / konut dışı ve yükseklik sınıfı. Etiketsiz binaların yüksekliği ve kullanımı daha doğru tahmin edilir. GHS-BUILT-H ile aynı kovada, CORS ✓ | Yüksek | S |
| 7 | **Kentsel ısı haritası**: Landsat C2 L2 yüzey sıcaklığı (Planetary Computer, token CORS ✓) | Yüksek | M |
| 8 | **Hedef programa göre dışa aktarma**: Rhino / ArchiCAD / Revit / SketchUp / Blender / QGIS / LightBurn. Yeni biçimler: **glTF/GLB, IFC4, 3MF** | Yüksek | M–L |
| 9 | **Parsel analizleri**: parsel içi eğim, kot farkı, **kazı/dolgu hacmi**, düz alan, en iyi yönlenme | Yüksek | M |
| 10 | **Gökyüzü görüş faktörü (SVF) ve görüş alanı (viewshed/isovist)**: mevcut yüzey modelinden hesaplanır, yeni veri gerekmez | Orta–Yüksek | M |
| 11 | **GEDTM30 "çıplak zemin" seçeneği** (CC BY 4.0, COG, CORS ✓). Copernicus GLO-30 bir DSM; kentte ve ormanda zemin yüksek çıkıyor | Orta–Yüksek | M |

---

## 1. Mevcut durum

### Güçlü yanlar (korunacak)
- **Sunucusuz, hesapsız, canlı açık veri.** Rakiplerin çoğunda üyelik ve ödeme var, burada yok.
- **Uçtan uca zincir**: veri → biçimlendirilmiş zemin (yol tablaları, dere yatakları, bina pedleri) → analiz → lazer
  plakaları ve paftalar. Lazer çıktısı (LightBurn, numara gravürü, blok paftası) piyasada eşi az bir özellik.
- **Dayanıklılık**: Overpass → OpenFreeMap → Overture yedek zinciri; Sentinel-2 için S3 listeleme yedeği.
- **Lisans disiplini**: NC veri yok, Google / Esri / Mapbox görüntüsünden türetme yok, CORS önceden kontrol ediliyor.
- **Tutarlı görsel dil**: `sheet.js` pafta sistemi, yeni tema token'ları, legend ikonlu zemin katmanı seçici.

### Ölçülen zayıflıklar
| Konu | Gözlem |
|---|---|
| Süre | Çanakkale, 1 km, standart ayar: bitmesi yaklaşık **50–60 sn**. İlerleme kartı ayrıntılı ve iyi, ama görünüm bu sürede **simsiyah** (açık temada da) |
| Yerleşim | Modelden sonra kurulum paneli (~%38) ve sonuç kartı (~%45) birlikte 3B görünümü daraltıyor. Kart, araç çubuğundaki **Reset** düğmesinin üstüne biniyor |
| Kod | `app.js` 184 KB, 1 916 satır, tek dosya. Ortak kütüphaneler 7,5 bin satır. **Web Worker yok**: priority-flood, D8, güneş saatleri (5 km'de 16 sn) ana iş parçacığında çalışıyor ve arayüzü donduruyor |
| Paylaşım | Paylaşmanın tek yolu `.atools-terrain` dosyası. Link yok |
| Zemin | Copernicus GLO-30 bir **DSM**. Çatılar morfolojik açmayla siliniyor, ama ağaç örtüsü ve yoğun kent dokusu zemini yükseltiyor |

---

## 2. Ürün konumu ve kullanıcı işleri

| Kullanıcı | Yapmak istediği iş | Bugün | Eksik |
|---|---|---|---|
| Öğrenci (1–3. sınıf) | Arazi maketi keser | Lazer plakaları ✓ | Malzeme ön ayarı, kerf payı, adım adım kılavuz |
| Öğrenci (proje) | Rhino/ArchiCAD'e bağlam alır | 3dm, DXF, OBJ ✓ | IFC (ArchiCAD/Revit), glTF (Blender/SketchUp), hedef programa göre paket |
| Öğrenci (analiz paftası) | Eğim, güneş, rüzgâr, su paftası | Haritalar ve pafta ✓ | Isı adası, SVF, görüş alanı, "bu ne demek" açıklamaları |
| Mimar / ofis | Yarışma ya da fizibilite için hızlı bağlam | ✓ | Parsel kazı/dolgu, kot tablosu, daha hızlı yükleme |
| Hoca | Sınıfa aynı alanı dağıtır | Proje dosyası | **Link**, salt okunur görüntüleyici |

Farklılaştırıcılar: lazer zinciri, analiz haritaları, hazır paftalar, Türkiye verisi, hesap gerektirmemesi. Yol haritası
bu beşini derinleştirmeli, genel bir "3B şehir modeli" yarışına girmemeli.

---

## 3. Açık veri araştırması

**Sütunlar.** *CORS*: 14.12.2026 tarihli canlı test sonucu (✓ = `Access-Control-Allow-Origin` döndü; ✗ = dönmedi;
? = test edilmedi ya da servis o an kapalıydı). *Öncelik*: P1 hemen, P2 sonraki ay, P3 araştır / sonra.
**Yöntem.** Proxy gerekiyorsa mevcut Netlify fonksiyonu (ücretsiz katman) kullanılır. "Statik ön işleme" yazan
kaynaklar küçük bir türev dosyaya çevrilip GitHub Pages'te aynı origin'den sunulur (bkz. §3.11).

### 3.1 Zemin (DEM / DTM)
| Kaynak | Ne verir | Lisans | Erişim / CORS | Site Model'e katkısı | Öncelik |
|---|---|---|---|---|---|
| **GEDTM30 v1.2** (OpenGeoHub, 2025–26) | Küresel 30 m **DTM**: çatı ve ağaç silinmiş; GLO-30 + AW3D + ICESat-2/GEDI ile ayarlanmış. Ayrıca belirsizlik (std) katmanı | CC BY 4.0 (Zenodo kaydı doğrulandı) | Tek küresel COG `s3.opengeohub.org`, **CORS ✓, Range 206** | "Çıplak zemin" seçeneği, DSM–DTM farkı haritası ("bitki ve yapı yüksekliği"), zemin belirsizliği legend'da | **P1** |
| DeltaDTM (TU Delft, 2024) | Kıyı DTM'i, 30 m, +10 m kotun altı, MAE yaklaşık 0,45 m | CC BY 4.0 | 4TU deposu, **CORS ✗** | Deniz seviyesi yükselmesi ve taşkın analizinin kıyıda doğruluğu | P2 (proxy ya da Türkiye kıyıları için statik COG) |
| Copernicus DEM AWS COG | GLO-30 / 90 | Copernicus | **CORS ✗** | Gerek yok, Mapterhorn karşılıyor | — |
| Mapterhorn ulusal lidar | 1–5 m (CH, NL, AT…) | kaynağa göre | ✓ (kullanılıyor) | Türkiye'de yok. Avrupa sitelerinde "lidar var" rozeti | — |

### 3.2 Binalar ve 3B
| Kaynak | Ne verir | Lisans | CORS | Katkısı | Öncelik |
|---|---|---|---|---|---|
| **GHS-BUILT-C R2023A** | 10 m: konut / konut dışı × yükseklik sınıfı (≤3, 3–6, 6–15, 15–30, >30 m) ve morfolojik yerleşim bölgesi | CC BY 4.0 | `jrc-ghsl` kovası, **✓** (dosyalar `ghs-built-c-fun/…/GHS_BUILT_C_FUN_E2018_GLOBE_R2023A_54009_10_V1_0.tif`). Mollweide: `ghsl.js` zaten okuyor | Etiketsiz binada yükseklik (90 m H'den 10 m sınıfa iner) ve kullanım (land use renkleri). Kent Analizi de faydalanır | **P1** |
| GHS-BUILT-V | Yapı hacmi (100 m) | CC BY 4.0 | ✓ (aynı kova) | Rapor: hacim yoğunluğu, emsal tahmini | P3 |
| 3D-GloBFP (2024–25) | Küresel bina tabanı ve yüksekliği (2020) | CC BY 4.0 (Zenodo doğrulandı; OSM / MS kökenli kısımlar ODbL) | Zenodo kıta zip'leri, tile yok | GHSL'den iyi olabilir. Önce Türkiye örneklerinde doğruluk testi; olursa statik PMTiles (bkz. §3.11) | P3 |
| Overture GeoParquet (S3) | Bina, yer, adres, idari sınır | ODbL / CDLA | `overturemaps-us-west-2` **✓**, expose-headers var | DuckDB-WASM ile doğrudan sorgu (bkz. §5.3); **adres** ve **divisions** (mahalle / ilçe adı) rapora | P2 |
| Google-MS-OSM birleşik (VIDA) | Ülke bölümlü GeoParquet | ODbL / CC BY 4.0 | Source Cooperative **✓** (`expose-headers: *`) | Overture'ın yedeği | P3 |
| **Ulusal LoD2 modeller** | NL 3DBAG (API **✓**), JP PLATEAU, CH swissBUILDINGS3D, DE eyaletleri (NRW, BY…), FR BD TOPO | açık (ülkeye göre) | 3DBAG ✓, diğerleri ? | Bu ülkelerde **gerçek çatı biçimleri**. Ülke adaptörü deseni: `opendata.js`'e `buildings3d(country)` | P3 (Avrupa ve Japonya kullanıcıları) |
| GlobalBuildingAtlas (Source Coop'ta LoD1) | — | **NC** | — | Kural gereği **kullanılmaz** | ✗ |

### 3.3 Arazi örtüsü ve çevre
| Kaynak | Ne verir | Lisans | CORS | Katkısı | Öncelik |
|---|---|---|---|---|---|
| **Impact Observatory yıllık LULC v02** | 10 m, 9 sınıf, **2017–2023 her yıl** | CC BY 4.0 | Planetary Computer: SAS token **✓**. STAC test anında 502 verdi, tekrarında 200 ✓ | "Change" grubuna yıl kaydırıcısı, kentleşme hızı. NEXT'te zaten listede | P2 |
| **Hansen Global Forest Change v1.12** | Yıllık ağaç kaybı 2001–2024 (30 m) | CC BY 4.0 | `storage.googleapis.com` **✓ (206)**. 10°'lik GeoTIFF: iç tile yapısı (COG mu?) kontrol edilmeli | Orman kaybı / yangın geçmişi. dNBR ile birlikte | P2 |
| **Yerel İklim Bölgeleri (LCZ)**, Demuzere 2022 | 100 m, 17 sınıf (kompakt yüksek … seyrek) | CC BY 4.0 (Zenodo doğrulandı) | Zenodo API **✓**. Dosya `lcz_filter_v1.tif`: Range ve redirect testi gerekli | Isı adası raporuna "kent dokusu tipi". Öğrenci için öğretici bir katman | P2 |
| Copernicus HRL (geçirimsiz yüzey, ağaç örtüsü yoğunluğu) | 10 m, %0–100 | Copernicus, ücretsiz | EEA servisleri test anında **kapalıydı** ("Temporary disruption") | Geçirimsiz oranı (yağmur suyu) ve ağaç örtüsü. EEA38 Türkiye'yi kapsıyor, karo dizini doğrulanmalı | P3 |
| Urban Atlas 2018 | 27 sınıf kentsel kullanım + nüfus, vektör | Copernicus | EEA, ? | **Türkiye FUA'ları dahil** (2012 genişlemesiyle 107 yeni FUA, Türkiye ve Batı Balkanlar). Kent Analizi'ne güçlü kaynak | P2 |
| CORINE | 100 m / 25 ha | Copernicus | EEA ArcGIS, origin yansıtıyor (NEXT) | Planlanmıştı | P3 |
| ESA WorldCover COG | 10 m | CC BY 4.0 | **✗** (doğrulandı) | Overture üzerinden kullanılıyor; değişiklik yok | — |

### 3.4 Zemin, jeoloji, afet
| Kaynak | Ne verir | Lisans | CORS | Katkısı | Öncelik |
|---|---|---|---|---|---|
| **Macrostrat** `geologic_units/map` | Noktadaki jeolojik birim, litoloji, yaş | CC BY 4.0 | **✓** | Rapora "Jeoloji" kartı. Kadıköy'de 1:5M IGME5000 döndü, yani **kaba ölçek**: "bağlam bilgisi, zemin etüdü değildir" notu şart | P2 |
| SoilGrids 2.0 | Kil / kum / pH / organik karbon, 250 m | CC BY 4.0 | REST **zaman aşımı** (ISRIC API'yi askıya almış). COG'ler `files.isric.org`, CORS ? | Peyzaj ve drenaj notu | P3 |
| GEM aktif faylar, USGS deprem | — | CC BY-SA / PD | ✓ (Climate'te kullanılıyor) | **Site Model raporuna da**: en yakın fay ve mesafesi | P1 (kod hazır, `hazards.js`) |
| AFAD TDTH | PGA, spektral ivme | açık lisans yok, e-Devlet girişi | ✗ | Yalnız **dış bağlantı** ("Bu noktayı TDTH'de aç") | P2 (link) |
| İBB deprem kayıp tahminleri | İlçe kitapçıkları (PDF) | belirsiz | — | İstanbul sitelerinde ilçe kitapçığına link | P3 |
| GEM küresel tehlike haritası | — | **NC** | — | Kullanılmaz | ✗ |

### 3.5 Güneş, iklim, ısı
| Kaynak | Ne verir | Lisans | CORS | Katkısı | Öncelik |
|---|---|---|---|---|---|
| **Landsat C2 L2 yüzey sıcaklığı** | 30 m (100 m'den örneklenmiş) LST, 1982'den bugüne | USGS, kamu malı | Planetary Computer token **✓**. (Earth Search'teki USGS kovası requester-pays olduğu için **olmaz**) | **Kentsel ısı haritası**: en sıcak yaz sahnesi ya da 3–5 sahnenin ortalaması, sitenin ortalamasından sapma olarak. `cog.js` hazır | **P1** |
| **Global Solar Atlas API** | GHI, DNI, PVOUT, **optimum eğim (OPTA)** | GSA verisi CC BY 4.0. API kullanım şartları **doğrulanmalı** (veri Solargis'in) | **✓** (`api.globalsolaratlas.info/data/lta`) | Açık gökyüzü ışınım haritasını ölçülmüş yıllık değerle kalibre etmek; çatı PV potansiyeli | P2 |
| NASA POWER | Günlük / iklimsel ışınım ve meteoroloji, kimlik doğrulama yok | NASA, açık | **✓** | Open-Meteo kotası dolunca yedek | P3 |
| PVGIS | — | — | **✗**, politikası tarayıcıdan çağrıyı açıkça yasaklıyor | **Kullanılmaz** (proxy de politikaya aykırı) | ✗ |
| Global Wind Atlas v3/v4 | 250 m, 10–200 m yükseklikte ortalama rüzgâr | CC BY 4.0 | Nokta API'si bulunamadı; ülke GeoTIFF'leri var | Rüzgâr maruziyet haritasını yerel ölçekte kalibre etmek. Türkiye için statik COG | P3 |
| Open-Meteo Flood (GloFAS) | Nehir debisi | CC BY 4.0 | **✓** | Büyük dere yakınındaki sitelerde debi grafiği | P3 |

### 3.6 Deniz ve kıyı
| Kaynak | Ne verir | Lisans | CORS | Katkısı | Öncelik |
|---|---|---|---|---|---|
| **IPCC AR6 bölgesel deniz seviyesi** (NASA / PO.DAAC, Zenodo 5914709) | Kıyı noktası ve ızgara bazında projeksiyon, 2020–2150, SSP'ler | CC BY 4.0 | 9 GB, doğrudan değil | Bugün **küresel ortalama** kullanılıyor. Türkiye ve Akdeniz kıyı noktaları için küçük bir JSON (birkaç KB) ile **yerel** değer. Kara hareketi (VLM) bileşeni dokümanla doğrulanmalı | **P1** (statik ön işleme) |
| EMODnet batimetri | — | CC BY 4.0 | ✓ (kullanılıyor) | — | — |

### 3.7 Nüfus ve sosyal veri
| Kaynak | Ne verir | Lisans | CORS | Katkısı | Öncelik |
|---|---|---|---|---|---|
| Meta HRSL | 30 m nüfus | CC BY 4.0 | S3 listelemesi **✗**. Tek dosya testi yapılmalı | GHS-POP'tan (90 m) ince. Raporda "sitede yaşayan yaklaşık kişi" | P3 |
| GHS-POP 2025 | 90 m | CC BY 4.0 | ✓ (Walkability'de) | **Site Model raporuna da** eklenmeli | P1 (kod hazır) |

### 3.8 Sokak düzeyi görüntü
| Kaynak | Ne verir | Lisans | CORS | Katkısı | Öncelik |
|---|---|---|---|---|---|
| **Panoramax** | Açık sokak fotoğrafları, STAC API | örnek sunucuya göre (etalab-2.0, CC BY-SA 4.0) | **✓**. Kadıköy'de görüntü bulundu | 3B görünümde fotoğraf noktaları; tıklayınca fotoğraf ve künyesi. Site gezisine gidemeyen öğrenci için | P2 |
| Mapillary | En geniş kapsam | CC BY-SA 4.0 | API **token ister** (istemci token'ı herkese açık olabilir) | Panoramax'ın boş kaldığı yerlerde | P3 |

### 3.9 Yer adları, POI, geocoder
| Kaynak | Lisans | CORS | Katkısı | Öncelik |
|---|---|---|---|---|
| **Photon** (Komoot, OSM) | ODbL | **✓** | Nominatim yoğunken arama yedeği; yazdıkça öneri | P1 |
| Foursquare OS Places | Apache 2.0 | Erişim kapılı (Iceberg / HF gated) | Overture places zaten yeterli | ✗ |

### 3.10 Türkiye'ye özel
| Kaynak | Durum | Öneri |
|---|---|---|
| İBB Açık Veri (CKAN) | API **CORS ✗** | Seçilmiş veri setleri (toplanma alanları, yeşil alan envanteri, ağaç envanteri?) statik GeoJSON'a çevrilir. Her veri setinin lisansı ayrıca kontrol edilir |
| İzmir BB Açık Veri (CKAN) | API **CORS ✗** | Aynı yöntem |
| TKGM parsel sorgu | Açık API yok | Mevcut yol doğru: kullanıcı KML indirip yükler. Adım adım kılavuz eklenmeli |
| Ulusal CBS Platformu | e-Devlet ile, açık lisans yok | Kullanılmaz |
| Sensor.Community | **CORS ✓**, açık | Climate'e yerel PM2.5 sensörü (CAMS'a ek) |
| Türkiye'de açık veri | Kapsamlı bir hukuki çerçeve yok (IPC–Mercator, 2026) | Belediye verisi dağınık. Önce küresel ve Copernicus kaynakları |

### 3.11 Altyapı: veri nereden ve nasıl okunur
- **Source Cooperative** (`data.source.coop`): CORS ✓, Range ✓, `expose-headers: *`. Ön işlenmiş türev verileri
  (Türkiye kıyıları için AR6 JSON, 3D-GloBFP PMTiles, Global Wind Atlas COG) burada **ücretsiz** yayımlamak mümkün.
  GitHub Pages'e göre daha uygun: repoyu şişirmez, büyük dosya sınırı yok. Hesap gerekir (ücretsiz). Not: bu, "sunucu
  yok" kuralının ruhuna uyar (statik dosya, kullanıcı verisi yok). Yine de **karar sahibinin onayı** gerekir.
- **Planetary Computer**: token uç noktası CORS ✓. IO LULC, Landsat ve ALOS / NASADEM kapısı.
- **CDSE STAC** (Copernicus Data Space): arama CORS ✓, varlık indirme kimlik doğrulaması istiyor → yalnız arama için.
- **Netlify proxy**: yalnız CORS'suz **ve** lisansı yeniden dağıtıma izin veren kaynaklar için (DeltaDTM, HRSL). Politikası
  açıkça yasaklayan servisler (PVGIS) için asla.

### 3.12 Bilinçli olarak dışarıda kalanlar (güncel liste)
GlobalBuildingAtlas, FABDEM, MERIT Hydro, CoastalDEM, GEM küresel tehlike haritası (NC), EOX cloudless 2017+, Google /
Esri / Mapbox görüntüleri, PVGIS (CORS politikası), Foursquare (erişim kapılı), AFAD TDTH ve Ulusal CBS (açık lisans yok).
→ `sources.html` bölüm 08'e eklenmeli.

---

## 4. Ürün geliştirme önerileri (Site Model)

### 4.1 Doğruluk ve güven
- **Güven katmanı**: her binanın yükseklik kaynağı (OSM etiketi / Wikidata / GHSL-C sınıfı / varsayılan) zaten
  GeoJSON'a yazılıyor. Bunu bir **zemin katmanı** ve rapor satırı yapmak gerekir: "Binaların %34'ü ölçülmüş, %66'sı
  tahmin". Zemin için de ayrı bir satır: "lidar / GLO-30 / GEDTM30".
- **DSM ↔ DTM**: GEDTM30 ile "zemin = DTM" seçeneği. Fark haritası "yapı ve bitki yüksekliği" olarak gösterilir
  (kanopi proxy'si yokken kaba bir ağaç yüksekliği).
- **Yükseklik kalibrasyonu**: GHS-BUILT-C sınıf aralığı ile GHS-BUILT-H ortalaması birlikte kullanılır. Kural: tahmin,
  sınıfın alt-üst sınırını aşamaz.

### 4.2 Yeni analizler (çoğu mevcut veriden)
| Analiz | Veri | Not |
|---|---|---|
| **Kazı / dolgu** (parsel ya da çizilen alan, hedef kot) | Mevcut DEM | m³, kesit, kazı-dolgu haritası. Mimara doğrudan yarar |
| **Parsel özeti** | DEM + parsel | En düşük / en yüksek kot, ortalama eğim, %5'ten düz alan, baskın bakı, köşe kotları tablosu (pafta) |
| **Gökyüzü görüş faktörü (SVF)** | `sunwind.js` yüzey modeli | Güneş hesabındaki ufuk taramasının yan ürünü, ucuz |
| **Görüş alanı (viewshed / isovist)** | Yüzey modeli | "Siteden deniz görünür mü, kale görünür mü?" Tıklanan noktadan |
| **Kentsel ısı** | Landsat LST | Sapma haritası. LCZ ile birlikte yorum |
| **Çatı güneş potansiyeli** | Işınım + GSA kalibrasyonu | Bina başına kWh/yıl, CSV |
| **Gürültü vekili** | OSM yol sınıfı + mesafe | "Kural tabanlı, ölçüm değildir" notuyla |
| **Geçirimsizlik ve yağmur suyu** | Arazi örtüsü (mevcut) + HRL | Sitedeki geçirimsiz oran ve basit akış katsayısı |
| **Deprem ve zemin kartı** | GEM, USGS, Macrostrat, TDTH linki | Raporda tek kart |
| **Zaman kaydırıcısı** | IO LULC 2017–23, Hansen, JRC su | "Change" grubu tek kaydırıcıyla |

### 4.3 Dışa aktarma
- **Hedef programa göre paketler**: kullanıcı biçimi değil programı seçer. Örnek: "ArchiCAD → IFC + DXF, metre, yerel
  koordinat, ağaçlar nokta".
- **glTF / GLB**: three.js `GLTFExporter` ile neredeyse bedava. Blender, SketchUp (eklentiyle), web sunumu ve Twinmotion
  için.
- **IFC4**: `IfcSite` (zemin mesh'i), `IfcBuildingElementProxy` (bağlam binaları), `IfcGeographicElement` (ağaçlar),
  georeferans `IfcMapConversion`. Revit ve ArchiCAD kullanan öğrenciler için **en büyük boşluk**. Kütüphanesiz,
  STEP metni olarak yazılabilir.
- **3MF** (renkli 3B baskı) ve **çok parçalı STL**: büyük maketin baskı tablasına göre karolara bölünmesi.
- **Lazer**: kerf telafisi, malzeme ön ayarları (MDF 3 mm, mukavva 2 mm, pleksi), adacıklar için köprü/tab, tabaka
  başına kesim süresi tahmini.

### 4.4 Performans
- **Worker havuzu**: `terrain.js` analizleri (fill, D8, HAND, TPI), `sunwind.js`, `landcover.js` ve COG çözme
  (`DecompressionStream` zaten tarayıcıda). Transferable `Float32Array` kullanılır, kopya yok.
- **Aşamalı inşa**: DEM gelir gelmez zemin çizilir, kamera serbest kalır. Binalar, ağaçlar ve analizler geldikçe eklenir.
  İlerleme kartı köşeye küçülür.
- **Önbellek**: DEM karoları, Overture PMTiles başlıkları, Sentinel sahne metadatası **Cache API**'de 7 gün tutulur.
  Tarayıcı içinde kalır, kural ihlali olmaz.
- **Örnek bütçe**: 1 km'de ilk görüntü 5 sn altında, tamamı 20 sn altında. 5 km'de ilk görüntü 10 sn altında.

---

## 5. Mimari

### 5.1 Kod düzeni (build adımı olmadan)
- `app.js`'i **yerel ES modüllerine** bölmek: `state.js` (tek durum nesnesi + olaylar), `build.js` (veri zinciri),
  `view/*.js` (three.js sahnesi, kamera, pusula), `ui/*.js` (panel, kart, katman seçici), `export/*.js`.
  `<script type="module">` yeter, build gerekmez.
- **Tek durum nesnesi**: proje dosyası, URL paylaşımı ve geri al / yinele aynı serileştirmeden çıkar.
- Tip güvenliği: dosya başına `// @ts-check` + JSDoc. Editör hataları yakalar, build gerekmez.

### 5.2 Veri kaynağı kaydı
Tek bir `assets/lib/sources.js` manifest'i. Her kayıtta: `id, ad, lisans, künye, kapsam bbox, çözünürlük, uç nokta,
cors: 'ok'|'proxy'|'static', loader`. Bundan üretilenler:
- `sources.html` içeriği,
- paftaların künye satırı (yalnız kullanılan kaynaklar),
- rapordaki "kullanılan veri" listesi,
- **gece CORS testi**: GitHub Actions'ta bu rapordaki curl testinin aynısı (Origin + Range). Kırılan kaynak için issue
  açılır, `sources.html`'de durum rozeti gösterilir.

### 5.3 DuckDB-WASM (P3, deneysel)
Overture GeoParquet'i (CORS ✓) bbox süzgeciyle doğrudan sorgulamak. PMTiles'ın vermediği öznitelikler (adres, tam
bina öznitelikleri, places kategorileri) gelir. Bedeli yaklaşık 6–8 MB WASM, o yüzden yalnız istenince yüklenir.

### 5.4 Test
- Mevcut unit ve Playwright testlerine **görsel regresyon** eklenir: sabit fixture ile 3B görünümün PNG'si, eşik %1.
- Analiz çıktıları için **altın dosyalar**: Kars Kalesi için fill / D8 sonucu hash'lenir.

---

## 6. UI / UX denetimi ve öneriler

### 6.1 Gözlemler (canlı site, 1280 px pencere)
1. İnşa sırasında görünüm **siyah**. Açık temada sert bir geçiş; kullanıcı bir şey bozuldu sanabilir.
2. İlerleme kartı çok iyi (kaynak, sürüm, "778 bina", "bulut %0"). Ama bir **süre tahmini** yok ve kart iş bitene kadar
   ekranı kilitliyor.
3. Model hazır olunca: sol panel yaklaşık %38, kart yaklaşık %45. 3B görünüm iki panelin arasındaki dar bir şeritte
   kalıyor. Kart araç çubuğunun Reset düğmesini örtüyor.
4. "Model ready." durumu panelin altında küçük bir yazı. Asıl başarı anı görünmüyor.
5. Zemin katmanı seçici (kategori çipleri ve legend ikonları) güçlü. 28 seçenek kategorilere iyi dağılmış.
6. Sol panelde 8 veri anahtarı, 3 detay seviyesi, 2 sayı alanı ve 3 biçimlendirme anahtarı var. Yeni kullanıcı için
   ayar yoğunluğu yüksek.

### 6.2 Öneriler
**Yerleşim**
- Model kurulunca sol panel **56 px'lik bir adım şeridine** insin (①②③④ ikonları; tıklayınca açılır). "Build model"
  düğmesi "Rebuild" olsun ve ayar değişince vurgulansın (eski model / yeni ayar farkı belli olsun).
- Sonuç kartı: genişliği sürüklenebilir, tek tıkla **sekme şeridine** katlanır (yalnız sekme başlıkları kalır). Araç
  çubuğu kartın solunda kalacak şekilde konumlanır (kart açıkken `right` boşluğu hesaplanır).
- 1024 px altında kart alttan açılan sayfaya (bottom sheet) dönüşür. Tablette salt görüntüleme.

**Akış**
- **Amaç seçimi** (ilk adım ya da boş ekranda dört kart): *Lazer maket · Rhino/CAD bağlamı · Analiz paftası · 3B baskı*.
  Her biri veri, detay, stil ve dışa aktarma varsayılanlarını kurar. "Gelişmiş" katlanır.
- **Boş durum**: siyah ekran yerine sitenin harita görüntüsü kalır, DEM gelince zemin 3B'ye "kalkar" (aşamalı inşa).
- **Başarı anı**: model gelince görünüm bir kez yavaşça döner, kartta "Sonraki adım" önerisi çıkar (ör. Lazer amacında
  Export → Laser'a götür).
- **Komut paleti** (Ctrl+K): "eğim", "kontur 1 m", "PNG indir", "kuzeyi yukarı" gibi komutlar. 28 katman ve 30'dan fazla
  dışa aktarma için hızlı yol.
- **Karşılaştırma kaydırıcısı**: iki zemin katmanı ya da 2017 ve bugün yan yana (perde efekti).
- **Paylaş** düğmesi: URL'yi kopyalar, QR kod gösterir (sınıf için).

**Öğretici katman**
- Her analiz satırında küçük bir **"?"**: iki cümlelik tanım, okuma örneği ve sınırlılık (ör. "TPI: komşularına göre
  yükseklik. Pozitif değer sırt demek. 30 m DEM'de 10 m'den küçük şeyleri göremez.")
- Rapor sekmesinde "Bu site için 5 tasarım notu" (Climate'teki kural tabanlı not motoru Site Model'e uygulanır).

**Erişilebilirlik**
- Klavyeyle kamera: oklar orbit, +/− zoom, Shift+oklar pan, `R` reset, `N` kuzey. `prefers-reduced-motion` desteği.
- Küçük mono gri metinlerin kontrastı ölçülmeli (WCAG AA 4.5:1). Anahtarlarda `role="switch"` ve `aria-checked`.
- Renk körlüğü: sürekli rampalarda viridis / cividis seçeneği, sınıflı haritalarda desen (hatch) seçeneği. Ink stili
  bunun temelini zaten veriyor.

### 6.3 Mikro ayrıntılar
- İlerleme satırlarında başarısız kaynak tek tıkla **"tekrar dene"** olsun. Eksik veri, legend'da rozetle gösterilsin.
- Sayı alanlarında birim içeride (`9 m`), ok tuşuyla ±1, Shift ile ±10.
- Site boyutu düğmelerinin yanında tahmini süre ve dosya boyutu ("5 km · yaklaşık 60 sn · 3dm yaklaşık 35 MB").

---

## 7. Yol haritası

| Faz | Süre | İş |
|---|---|---|
| **0: Hızlı kazanımlar** | 1–2 hafta | Kaynak kaydı ve gece CORS testi · URL paylaşımı · panelin şeride inmesi, kart katlanması, Reset çakışmasının düzeltilmesi · siyah ekran yerine harita · Photon yedeği · fay, deprem ve nüfus bilgisinin Site Model raporuna eklenmesi (kod hazır) · GHS-BUILT-C yükseklik ve kullanım |
| **1: Çekirdek** | 3–5 hafta | Worker'lar ve aşamalı inşa · amaç ön ayarları · hedef programa göre dışa aktarma + glTF · kazı/dolgu ve parsel özeti · Landsat ısı haritası · AR6 yerel deniz seviyesi (statik JSON) · Macrostrat kartı |
| **2: Derinlik** | 2–3 ay | GEDTM30 DTM seçeneği ve güven katmanı · SVF ve viewshed · IFC4 · IO LULC zaman kaydırıcısı ve Hansen · Panoramax fotoğrafları · Global Solar Atlas kalibrasyonu · lazer kerf ve malzeme ön ayarları |
| **3: Keşif** | sonra | DuckDB-WASM · ulusal LoD2 adaptörleri (NL, JP, CH, DE) · 3D-GloBFP doğruluk testi · LCZ · Urban Atlas ve HRL · PWA / çevrimdışı · sınıf modu (salt okunur link, öğretmen notları) |

Her faz sonunda: `README.md`, `sources.html` ve `tests/README.md` güncellenir, özel devir notuna (repo dışında) bir not yazılır.

---

## 8. Riskler ve açık sorular
- **Lisans doğrulaması bekleyenler**: Global Solar Atlas API kullanım şartları (veri Solargis'in), Panoramax örnek
  sunucu lisansları, Hansen tile'larının COG yapısı, LCZ dosyasında Range ve redirect davranışı, Meta HRSL dosya CORS'u,
  AR6 bölgesel verisinde VLM bileşeni.
- **Servis kesintileri**: EEA servisleri test anında kapalıydı, Planetary Computer STAC bir kez 502 verdi, SoilGrids
  REST yanıt vermedi. Kayıt ve gece testi (§5.2) tam bu yüzden ilk iş.
- **"Sunucu yok" kuralı**: Source Cooperative'te statik türev veri ve Netlify proxy kullanımı kararı sahibine ait.
- **Kota**: Landsat ve IO LULC, Planetary Computer'a yük bindirir. Sahne seçimini küçük tutmak ve Cache API kullanmak
  gerekir.
- **Doğruluk iddiası**: ısı, gürültü, rüzgâr ve jeoloji katmanlarının hepsi "erken tasarım ve eğitim içindir" notunu
  legend'da taşımalı (mevcut ilke).

---

## Ek A: CORS test sonuçları (14.12.2026)

Yöntem: `curl -D - -H "Origin: https://corrugatedworks.github.io" -H "Range: bytes=0-1023" <url>`

| Uç nokta | HTTP | ACAO |
|---|---|---|
| GEDTM30 COG (s3.opengeohub.org) | 206 | `*` |
| GHSL kovası (GHS-BUILT-C) | 200 | `*` |
| Planetary Computer SAS token | 200 | `*` |
| Planetary Computer STAC | 502 → 200 | `*` |
| Macrostrat | 206 | `*` |
| SoilGrids REST | zaman aşımı | — |
| NASA POWER | 200 | `*` |
| PVGIS | 200 | **yok** |
| Panoramax | 200 | origin yansıtıyor |
| EEA discomap (HRL) | 503 (kesinti sayfası) | — |
| Meta HRSL S3 listesi | 200 | **yok** |
| Hansen GFC (GCS) | 206 | `*` |
| Copernicus DEM (AWS) | 206 | **yok** |
| 3DBAG API | 200 | `*` |
| Overture S3 | 200 | `*` |
| İBB CKAN | 200 | **yok** |
| İzmir CKAN | 200 | **yok** |
| Sensor.Community | 200 | `*` |
| Global Solar Atlas API | 200 | `*` |
| Zenodo API | 200 | `*` |
| Open-Meteo Flood | 200 | `*` |
| ESA WorldCover COG | 206 | **yok** |
| CDSE STAC | 200 | `*` |
| Photon | 200 | `*` |
| Source Cooperative | 206 | `*` |
| EMODnet WCS | 200 | `*` |
| Mapillary (token yok) | 500 | `*` |
| DeltaDTM (4TU) | 200 | **yok** |

## Ek B: Kaynaklar
- GEDTM30: [Zenodo v1.2.0](https://zenodo.org/records/14900180), [PeerJ makalesi](https://peerj.com/articles/19673), [OpenTopography metadata](https://object.cloud.sdsc.edu/v1/AUTH_opentopography/www/metadata/GEDTM30_metadata.pdf)
- DeltaDTM: [4TU](https://data.4tu.nl/datasets/1da2e70f-6c4d-4b03-86bd-b53e789cc629), [Scientific Data](https://www.nature.com/articles/s41597-024-03091-9)
- 3D-GloBFP: [ESSD](https://essd.copernicus.org/articles/16/5357/2024/), [Zenodo](https://zenodo.org/records/15487006)
- GHS-BUILT-C: [AWS Registry](https://registry.opendata.aws/ghs-built-c/), [JRC](https://data.jrc.ec.europa.eu/dataset/3c60ddf6-0586-4190-854b-f6aa0edc2a30)
- PVGIS API politikası: [JRC](https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/getting-started-pvgis/api-non-interactive-service_en)
- SoilGrids: [ISRIC SSS](https://docs.isric.org/globaldata/soilgrids/SoilGrids_faqs_02.html), [REST](https://rest.isric.org/)
- Macrostrat: [API](https://macrostrat.org/api/v2/geologic_units/map), [tiles](https://tiles.macrostrat.org/)
- LCZ: [ESSD](https://essd.copernicus.org/articles/14/3835/2022/), [GEE katalog](https://developers.google.com/earth-engine/datasets/catalog/RUB_RUBCLIM_LCZ_global_lcz_map_latest)
- Planetary Computer: [SAS](https://planetarycomputer.microsoft.com/docs/concepts/sas), [landsat-c2-l2](https://planetarycomputer.microsoft.com/api/stac/v1/collections/landsat-c2-l2), [IO LULC](https://planetarycomputer.microsoft.com/dataset/group/io-land-cover)
- Urban Atlas: [Copernicus Land](https://land.copernicus.eu/local/urban-atlas/urban-atlas-2018), HRL: [EEA katalog](https://sdi.eea.europa.eu/catalogue/geoss/api/records/486f77da-d605-423e-93a9-680760ab6791)
- Hansen GFC: [GEE katalog](https://developers.google.com/earth-engine/datasets/catalog/UMD_hansen_global_forest_change_2024_v1_12)
- Global Wind Atlas: [World Bank](https://datacatalog.worldbank.org/search/dataset/0038957/global-wind-atlas), [DTU](https://wasp.dtu.dk/wind-atlases/global-wind-atlas)
- NASA POWER: [hourly API](https://power.larc.nasa.gov/docs/services/api/temporal/hourly/), [SSS](https://power.larc.nasa.gov/docs/faqs/solar/)
- Meta HRSL: [AWS Registry](https://registry.opendata.aws/dataforgood-fb-hrsl/)
- AR6 deniz seviyesi: [NASA aracı](https://sealevel.nasa.gov/data_tools/17), [PO.DAAC](https://podaac.jpl.nasa.gov/announcements/2021-08-09-sea-level-projections-from-the-ipcc-6th-assessment-report), [lisans](https://sealevel.nasa.gov/data/tools/ipcc-ar6-projections-licensing-and-acknowledgements)
- Panoramax: [OSM wiki](https://wiki.openstreetmap.org/wiki/Panoramax), [Wikipedia](https://en.wikipedia.org/wiki/Panoramax)
- Source Cooperative CORS: [PR #93](https://github.com/source-cooperative/data.source.coop/pull/93)
- Foursquare OS Places: [blog](https://foursquare.com/resources/blog/data/evolving-fsq-open-source-places/)
- 3DBAG: [TU Delft](https://3d.bk.tudelft.nl/projects/3dbag/)
- AFAD TDTH: [İndigo dergisi](https://indigodergisi.com/2025/04/sokak-deprem-risk-analizi-afad-turkiye-deprem-tehlike-haritasi/)
- İBB deprem kitapçıkları: [depremzemin.ibb.istanbul](https://depremzemin.ibb.istanbul/en/possible-earthquake-loss-estimates-district-booklets)
- Türkiye açık veri durumu: [IPC brief (2026)](https://ipc.sabanciuniv.edu/Content/Images/CKeditorImages/20260731-17071190.pdf)
