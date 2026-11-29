# Para kazanma: Site Model odaklı

## Benzerleri ve iş modelleri
- **Cityweft** (3D bina + arazi, eklentiler): kullandıkça öde €30/km²; aylık €99 (20 km²), €199 (50 km²), €499 (200 km²); öğrenciye %70 indirim; ülke bazında premium veri eklentisi.
- **CADMAPPER**: 1 km²'ye kadar ücretsiz; 100 km²'ye kadar "küçük ücretli" dosya; akademik indirim. Freemium + dosya başına ödeme.
- **Equator Studios** (arazi/parsel, CAD/GIS/baskı): site başı $30; aylık $67 (5 site), $109 (8), $169 (15).
- **PlaceMaker** (SketchUp/Revit): eklenti lisansı (~$199, eski fiyat) → yıllık abonelik + kredi sistemi.
- **CGTrader şehir modelleri**: hazır paket satışı; 5×5 km sahneler "özel paket $99'dan", 100 km² ~$999, Londra 25 km² $4.715.
- **Fiverr serbest çalışanlar**: Google Earth'ten site modeli $50–100.
- **Maket atölyeleri** (lazer kesim topografya): teklif usulü; malzeme maliyeti ~$10–60/sq ft.

## Bizim için olası modeller
- **Freemium alan sınırı**: ≤1 km² ücretsiz; 2–5 km² ücretli (dosya başı ~$15–40) ya da kredi paketi.
- **Abonelik**: aylık km² kotası (öğrenci/ofis kademeleri); öğrenciye ucuz, ofise pahalı.
- **Ücretli çıktılar**: Rhino NURBS, lazer kesim paketi, GeoTIFF/Shapefile, yüksek çözünürlük ücretli; önizleme ücretsiz.
- **Lazer kesim / 3D baskı maket siparişi**: dosya hazır → atölye ortaklığı, komisyon (en somut fiziksel gelir).
- **Okul/stüdyo lisansı**: mimarlık bölümlerine dönemlik toplu lisans.
- **Rhino/Grasshopper eklentisi**: aynı motor, food4rhino üzerinden ücretli eklenti.
- **Bağış / sponsor** (Ko-fi, GitHub Sponsors): en kolayı, en az gelir.

## Artılarımız
- Tarayıcıda, kurulum ve hesap yok; tek tıkla Rhino/CAD/GIS/lazer/STL.
- Rakiplerde az olan analizler: 25 harita (eğim, taşkın, güneş, rüzgâr, arazi örtüsü, değişim), lazer plakaları, NURBS.
- Türkiye'ye uygun (TKGM parseli, AFAD, TAKS/KAKS); Türkçe pazarda rakip yok gibi.
- Sunucu maliyeti neredeyse sıfır (her şey kullanıcının tarayıcısında).

## Eksilerimiz / riskler
- **Lisanslar ticari kullanımı sınırlıyor:**
  - Open-Meteo ücretsiz API'si ticari olmayan kullanım için; ticari için ücretli plan gerekir.
  - OSM karo sunucusu, Nominatim ve Overpass ortak sunucuları ticari yoğun kullanıma kapalı; kendi ya da ücretli servis gerekir.
- **Veri kalitesi**: binalar OSM/Overture'a bağlı; yükseklikler çoğunlukla tahmin. Rakipler (Cityweft) ülke bazında ölçülmüş premium veri satıyor.
- **Ödeme ve hesap altyapısı yok**: ödeme almak için sunucu, hesap ve faturalama gerekir; bu "sunucu yok" yaklaşımıyla çelişiyor.
- **Canlı servis bağımlılığı**: OSM meşgulken kalite düşüyor; ücretli üründe bu kabul edilmez.
- **Tek kişi, destek yükü**; bilinirlik ve SEO henüz yok.

## Kısa sonuç
- En gerçekçi başlangıç: ≤1 km² ücretsiz + büyük alan / premium çıktı için dosya başı ödeme; ardından okul lisansı ve maket siparişi ortaklığı.
- Önce: ücretli Open-Meteo planı, kendi geocoder/karo/Overpass kaynağı ve basit bir ödeme altyapısı (ör. Lemon Squeezy, Stripe).

## Plan: yalnızca Site Model yayında
### Rakiplerin yapıp bizim (henüz) yapamadıkları
- **Ödeme / hesap**: sunucumuz yok → lisans anahtarını ödeme servisi satar, tarayıcı imzasını doğrular (sunucu gerekmez).
- **Ölçülmüş bina yükseklikleri**: bizde OSM + GHSL tahmini; öğrenci maketine yeter, ofis için zayıf.
- **Çok büyük alan (50–100 km²)**: tarayıcı belleği ve canlı servisler sınırlıyor; pratik üst sınır birkaç km².
- **Kesintisiz çalışma**: OSM ortak sunucuları meşgulken kalite düşüyor.
- **Ticari lisans**: Site Model verisi çoğunlukla ticari açık (Sentinel-2 2016, WorldCover, GHSL, JRC, Meta CHM, Overture); sorunlu olanlar Open-Meteo, Nominatim, OSM karoları, Overpass. Ücretsizken sorun yok; ücret alınca değişmeli.

### Başlangıç senaryosu (1. yıl, yaklaşık)
- **Fiyat**: ≤1 km² ücretsiz (tüm çıktılar); 1–5 km² model başı öğrenci ~$5, ofis ~$22; okul dönemlik ~$450. (Cityweft 5 km² ≈ €150.)
- **Gider / yıl**: alan adı ~$15; barındırma (Cloudflare Pages) ve CHM proxy (Netlify) $0; Open-Meteo ticari ~$350; arama/karo $0 (ücretsiz kotalar, OpenFreeMap); Overpass yedeği $0–120; ödeme komisyonu ~%5 + $0,5/işlem; şahıs şirketi + mali müşavir ~$600–1.200.
  - Toplam: ücretsizken ~$15; ücretliyken ~$1.000–1.700.
- **Gelir / yıl**:
  - Düşük (1.000 kullanıcı): 20 öğrenci + 2 ofis + bağış ≈ $250 → net –$1.000.
  - Orta (4.000): 120 öğrenci + 15 ofis + 1 okul + bağış ≈ $1.650 → başa baş.
  - İyi (12.000): 500 öğrenci + 50 ofis + 4 okul + atölye komisyonu ≈ $6.000 → +$4.500.
- **Sonuç**: şirket ve ödemeye orta senaryonun işaretleri görülünce geç; o zamana kadar ücretsiz + bağışla tanınırlık topla.

### Adımlar, sırasıyla
1. Site Model'e kendi açılış sayfası: kısa tanıtım, örnek görseller, lazer ve STL öne çıkar; diğer araçlara bağlantı yok.
2. Yayın: yalnızca Site Model'i içeren public repo ya da private repodan Cloudflare Pages; alan adı.
3. Atıf ve lisans sayfası; OSM/Overture atıfı indirilen dosyalarda da.
4. Ölçüm: GoatCounter, geri bildirim formu (web3forms var), bağış linki, "büyük alan / premium çıktı" bekleme listesi.
5. Tanıtım: 1 dk video (konum → lazer dosyası → kesilmiş maket), Instagram/LinkedIn, 10 hoca ve stüdyoya e-posta, öğrenci toplulukları, bir maket atölyesiyle örnek maket.
6. Talep görülünce: şahıs şirketi; ödeme servisi (Stripe ve PayPal Türkiye'de yok; TL için Shopier/iyzico, döviz için Paddle/Lemon Squeezy, Türkiye'ye ödeme desteği kontrol edilecek); lisans anahtarı, 1 km² sınırı, Open-Meteo planı.
7. Sonra: okul lisansı; atölye ortaklığı (dosya bizden, kesim onlardan, komisyon).
