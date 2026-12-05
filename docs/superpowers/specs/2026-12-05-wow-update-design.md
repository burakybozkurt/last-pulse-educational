# Last Pulse — "Wow" Güncellemesi Tasarımı

Tarih: 2026-12-05 · Dal: `feat/wow-update` (main'e dokunulmaz)

## Amaç ve neden
Bitirme projesi (sertifika) sunumu. Jüri oyunu **canlı oynayarak / izleyerek** değerlendirecek, kodu incelemeyecek.
Bu yüzden öncelik: ilk 3 dakikanın görsel etkisi, anlaşılırlık (oyuncu ne yapacağını bilsin) ve demonun
herhangi bir bilgisayarda takılmadan, hatasız çalışması.

Öğretmene verilecek liste: https://claude.ai/artifact/UCqYCNYNVyxs8P4rpUuHdd (durum sütunu iş bitince güncellenir).

## Hedefler (22 madde)
**Faz 1 — Hata & performans (en önemli)**
1. Sistematik hata taraması (tarayıcıda her bölüm, araç, yaya modu, üs, garaj, diyalog).
2. Bilinen: nehir kenarı dikdörtgen kesik görüntü; üst HUD'da "E1 x1.00" pusula altında kalıyor; favicon 404.
3. Performans: ~520 draw call / 790 geometri → statik prop birleştirme + instancing; gölge kamerası daraltma.
4. Otomatik kalite: kare süresi ölçülür, eşik aşılırsa pixelRatio → gölge → post-fx kademeli düşer.

**Faz 2 — Atmosfer**
5. Post-processing: RenderPass → UnrealBloom → tek birleşik shader (renk tonu/LUT benzeri grading, vinyet,
   film greni, kromatik sapma + hasar kızarıklığı + nabız) → OutputPass. Düşük kalitede kapalı.
   Bölüm başına grading: B1 serin yeşil, B2 alacakaranlık turuncu, B3 kızıl.
6. Hava durumu: yağmur (instanced çizgiler, kameraya bağlı hacim), şimşek (anlık hemisphere/directional flash
   + gecikmeli gök gürültüsü sentezi), sis yoğunlaşması. Bölüm/rastgele tetiklenir; Hızlı Demo'da sabit fırtına.
7. Sokak lambaları: yol kenarı boyunca ~35–45 m aralıklarla; %55 tam yanan, %25 yanıp sönen (düzensiz flicker),
   %20 bozuk (eğik direk, kırık ampul). Hepsinde emissive ampul + sahte ışık konisi + zemin ışık lekesi;
   gerçek PointLight havuzu (en yakın 4–6 lamba). Gece karanlığına göre yoğunluk.

**Faz 3 — Gerilim**
8. Görünür dev sürü: hordeZ'de 300+ instanced zombi, vertex shader yürüme animasyonu, toz bulutu partikülleri,
   mesafeye bağlı kükreme ses katmanı. Minimapte sürü bandı.
9. Çarpışma hissi: savrulan zombiler (balistik + spin + sekme, sonra solma), kombo ≥3'te 0.35 sn ağır çekim
   (timeScale), vuruş duraksaması, ön cama yeşil sıçrama (HUD overlay), kamera sarsıntısı ayarı.
10. "Last Pulse" kalp atışı: can/gövde düşükken kalp sesi (WebAudio sentez), ekran nabız efekti (shader),
    müzik yoğunluğu sürü mesafesine göre (low-pass filtre + gerilim katmanı).

**Faz 4 — Dünya detayı**
11. Yıkık kulübeler (çökük çatı, kırık cam, eksik tahta, yosun) — yol kenarı, seed'li dağılım.
12. Terk edilmiş arabalar (paslı, kapı açık, patlak lastik, devrik; birkaçı yolda engel/collider).
13. Model kalitesi: ağaç/kaya/bina/araç modellerinde renk varyasyonu (vertex color), pah/kenar kırma, detay.

**Faz 5 — Zombiler**
14. Atlayan zombi (Leaper): durum makinesi idle→stalk→crouch→leap→latched. Araca: kaputa yapışır, görüşü
    kısmen kapatır, hasar verir; direksiyon sert sağ-sol sallama ile düşer. Yayaya: atlayıp yere düşürür,
    tuş spam ile kurtulma.
15. Zırhlı zombi: önden çarpmada az hasar alır + aracı sektirir; yandan/drift ile ölür.
16. Görünüm çeşitliliği: kıyafet renk paleti, boy ölçeği, yırtık/kan detayı, aksesuar (kask, şapka, çanta).

**Faz 6 — Oyuncu deneyimi**
17. Öğretici: B1'in ilk ~300 m'sinde adım adım görev şeridi (sür → nitro → drift → korna → in/bin → malzeme
    topla → NPC kurtar → sürüden kaç). İlk oyunda otomatik, "Atla" var, menüden tekrar oynanabilir.
    Kaydedilir (saveManager bayrağı).
18. Checkpoint garajları: CHECKPOINT_GATES (z −410, −810) noktalarına küçük garaj yapısı + etkileşim alanı.
    Mevcut garaj UI'si "saha modu"nda açılır: kilidi açık araçlar arası geçiş + geliştirme satın alma.
    Garaj açıkken oyun duraklar (sürü ilerlemez).
19. Tahliye Tepesi finali: hedefe varınca 60 sn direniş, helikopter iniş animasyonu, sonra mevcut endGame akışı
    (B1 ilk bitirişte üs keşif sineması korunur).
20. Sefer sonu istatistikleri (ezilen, en uzun kombo, kurtarılan, süre, en yüksek hız) + başarımlar
    (localStorage, oyun içi bildirim).
21. Hızlı Demo düğmesi: ana menüden tek tıkla gece + fırtına + sürü yakın, B1 ortasından başlar.
22. Gamepad: Gamepad API, sürüş/yetenekler/menü, titreşim.

## Non-goals / anti-goals
- main.js'i bölmek, test altyapısı (jüri kodu incelemiyor).
- Yeni npm bağımlılığı yok (Three.js addons yeterli).
- Low-poly stili terk etmek yok; "gerçekçi" = ışık, renk varyasyonu, detay yoğunluğu.
- Anti-goal: herhangi bir özellik orta seviye bir laptopta FPS'i 50'nin altına düşürürse başarısız sayılır.
- Anti-goal: mevcut çalışan akışları (üs, kabin, diyalog, sinematik) bozmak.

## Yaklaşımlar
- **Post-fx:** (a) Three.js addons + birleşik özel shader — seçildi: bağımlılık yok, tek ek tam ekran geçiş.
  (b) pmndrs `postprocessing` — daha optimize birleştirme ama yeni bağımlılık. (c) Sadece CSS overlay — ucuz ama
  bloom yok.
- **Sürü:** (a) InstancedMesh + vertex shader animasyonu — seçildi. (b) Mevcut zombi nesnelerini çoğaltmak — draw call
  patlar. (c) Billboard sprite — low-poly stille uyumsuz.
- **Savrulma:** sahte balistik fizik — seçildi; fizik motoru (cannon/rapier) yeni bağımlılık ve ağır.
- **Lambalar:** ışık havuzu — seçildi; her lambaya PointLight forward renderer'da çökertir.

## Kısıtlar
- Three.js 0.172, Vite 6, Electron 45. Tarayıcı + Electron'da çalışmalı.
- Her faz sonunda oyun demo-hazır; her faz ayrı commit.
- Doğrulama: her faz sonunda playwright ile tarayıcıda çalıştırma + ekran görüntüsü + konsol hatası kontrolü +
  renderer.info ile draw call ölçümü.

## Kararlar (benim, kullanıcı itiraz edebilir)
- Lamba dağılımı 55/25/20.
- Checkpoint garajında harcama: üs deposu + o seferin ganimeti birlikte.
- Öğretici ayrı bölüm değil, B1'in başına gömülü görev şeridi.
- Final süresi 60 sn; zorluk ayarına göre 45/60/75.
