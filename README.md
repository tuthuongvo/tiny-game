# Biệt Đội Tí Hon

Game bắn súng đội hình nhỏ chạy trên trình duyệt, lấy cảm hứng từ Tiny Troopers. Viết bằng TypeScript, Three.js và Vite.
![alt text](image.png)
Demo: https://tiny-game-nine.vercel.app/

## Chạy game

```bash
npm install
npm run dev        # chạy phát triển tại http://localhost:5173
npm test           # chạy kiểm thử (Vitest)
npm run build      # kiểm tra kiểu và build production vào thư mục dist
npm run preview    # xem bản build
```

## Cách chơi

- Kéo **joystick** góc trái dưới (hoặc phím WASD / mũi tên) để di chuyển. Lính tự động bắn kẻ địch trong tầm.
  Vẫn có thể chạm hoặc nhấp lên bản đồ để đặt điểm đến.
- **Pháo kích** (nút tròn lớn, phím Space): gọi 6 quả đạn pháo xuống cụm địch đông nhất. Có thời gian hồi.
- **Lựu đạn** (G) và **Tên lửa** (R): tự ngắm cụm địch gần nhất. Nếu không thấy địch, chạm lên bản đồ để chọn chỗ ném.
- **Hộp cứu thương** (H): hồi 60% máu cho cả đội.
- Đi vào xe đang đỗ để lên xe, nút **Xuống xe** (E) để xuống. Xe tăng húc đổ hàng rào.
- Lính chết rơi huy chương. Nhặt huy chương để hồi sinh lính.
- **Vai trò lính** (huy hiệu ở góc chân dung): lính trường (vũ khí bạn chọn), xạ thủ (súng máy),
  cứu thương (tự hồi máu đồng đội ở gần), bắn tỉa (tầm xa), công binh (lựu đạn mạnh hơn, sửa xe).
- **Ẩn nấp**: đứng sát bao cát, thùng hoặc hàng rào thì bắn qua được và chỉ nhận nửa sát thương đạn
  từ phía bên kia (khiên xanh hiện trên đầu lính).
- **Thùng phuy đỏ** nổ khi bị bắn, làm hại cả hai phe và kích nổ thùng bên cạnh. Thùng gỗ vỡ được và có thể rơi đồ.
- Một số màn có **địch tiếp viện** khi đội tiến vào khu vực, sau một khoảng thời gian, hoặc chở tới bằng
  **xe chở quân** (phá xe trước khi thả quân thì lính trên xe chết theo).
- **Quân số theo màn** (ghi trên thẻ màn): màn 1 và 2 có 1 lính, màn 3 và 4 có 2, màn 5 đến 7 có 3, màn 8 đến 10 có 4.
  Huấn luyện có 1 lính, Sinh tồn có 4. Nhiệm vụ ngẫu nhiên theo độ khó: mức 1 có 1 lính, mức 2 có 2, mức 3 và 4 có 3,
  mức 5 có 4 (thử thách hằng ngày ở mức 4 nên có 3 lính). Đội chỉ có 1 lính thì lính chết là thua ngay.
  Kỹ năng "Tuyển thêm lính" đã bỏ; save cũ được hoàn lại số tiền đã mua.
- Nếu đội đã hạ hết địch trên bản đồ mà chưa đi vào vùng kích hoạt tiếp viện, đợt tiếp viện vẫn tới.
- 10 màn chơi với các mục tiêu: tiêu diệt, phá công trình, giải cứu, rút quân, hạ boss,
  **hộ tống** (xe tiếp tế chỉ chạy khi đội ở gần và không có địch quanh xe),
  **giữ vị trí** (đứng trong vòng tròn đủ số giây) và **đặt bom** (đứng yên 3 giây, chạy xa trước khi bom nổ).
- Kẻ địch: bộ binh, xạ thủ, ném lựu đạn, xung phong, giáp nặng, ổ súng, **bắn tỉa** (tia laser đỏ báo trước khi bắn),
  **chó nghiệp vụ**, **xe jeep** và **xe tăng địch**, cùng 3 boss (Chỉ huy, Đại tướng, Tướng Thép).
- **Lính cảm tử** (đeo thuốc nổ đỏ): lao vào đội, tới sát thì kích nổ (vòng đỏ hiện ra, kêu bíp) và nổ sau 0,8 giây.
  Bị bắn hạ thì quả bom rơi ra tại chỗ và vẫn nổ sau 1,6 giây. Vụ nổ làm hại cả hai phe, nên hạ lính cảm tử giữa
  đám địch sẽ có lợi. Tự nổ thì không được điểm. Xuất hiện ở màn 4, 5, 8, 9, nhiệm vụ ngẫu nhiên từ mức 2
  và Sinh tồn từ đợt 4.
- **Lính khiên**: khiên thép chặn 90% sát thương đạn bắn tới từ phía trước (góc 120°). Đánh bọc hông, sau lưng,
  hoặc dùng lựu đạn, tên lửa, pháo kích (vụ nổ không bị khiên chặn). Màn 5, 7, 10; Sinh tồn từ đợt 5.
- **Lính phun lửa** (bình xăng đỏ sau lưng): áp sát và phun lửa hình nón tầm 4,5, đốt mọi lính trong nón
  (32 máu mỗi giây). Tường và vật cản chắn được lửa. Màn 6, 8, 9; Sinh tồn từ đợt 6.
- **Lính gọi pháo** (ba lô bộ đàm, ăng-ten nháy đèn): đứng xa tới 15 đơn vị, cứ 9 giây gọi 3 quả pháo xuống chỗ đội
  đang đứng. Vòng đỏ báo trước 2,2 giây, chạy ra kịp thì không sao. Đã gọi rồi thì hạ lính gọi pháo vẫn không
  hủy được loạt đạn. Pháo của địch không làm hại địch. Màn 7, 9, 10; Sinh tồn từ đợt 7.
- Nhiệm vụ ngẫu nhiên có lính khiên và lính phun lửa từ mức 3, lính gọi pháo từ mức 4.
- **Lính cứu thương địch** (áo trắng, ba lô chữ thập đỏ): chạy tới đồng đội bị thương, hồi 14 máu mỗi giây cho
  địch trong bán kính 3,5 (không hồi boss và xe). Màn 3, 6, 9; Sinh tồn từ đợt 5.
- **Lính đặt mìn**: cứ 3,5 giây đặt một quả mìn phía trước, về hướng đội (tối đa 3 quả mỗi lính). Mìn mờ khi ở xa,
  rõ khi đội tới gần trong 5 đơn vị. Dẫm vào thì kêu bíp và nổ sau 0,3 giây (50 sát thương). Địch đi qua không kích nổ.
  Vụ nổ gần mìn làm mìn nổ theo, nên ném lựu đạn để dọn mìn. Màn 4, 6, 9; Sinh tồn từ đợt 6.
- **Ninja**: tàng hình (chỉ còn bóng mờ, không hiện trên bản đồ nhỏ) khi đội ở xa hơn 4 đơn vị. Lính ta không tự bắn
  và lựu đạn không tự ngắm vào ninja đang tàng hình. Áp sát thì hiện hình và chém 30 sát thương.
  Trúng đòn (kể cả vụ nổ) thì lộ diện 1,5 giây. Màn 7, 8, 10; Sinh tồn từ đợt 8.
- **Lính súng cối**: bắn đạn vòng cầu qua tường, tầm 17, vòng đỏ báo chỗ rơi trong 1,8 giây (40 sát thương).
  Bị áp sát dưới 5 đơn vị thì lùi lại, không bắn được. Màn 5, 8, 9; Sinh tồn từ đợt 7.
- **Sĩ quan** (cờ đỏ sau lưng, vòng vàng mờ dưới chân): bộ binh địch trong bán kính 7 bắn nhanh hơn 25% và chịu
  ít hơn 15% sát thương. Không tăng cho xe, chó, ổ súng và boss. Hạ sĩ quan là mất tác dụng. Màn 5, 7, 10; Sinh tồn từ đợt 9.
- Nhiệm vụ ngẫu nhiên: lính cứu thương địch từ mức 2; lính đặt mìn và ninja từ mức 3; lính súng cối và sĩ quan từ mức 4.
- Kiếm **tiền**, **kim cương** (rơi hiếm, boss rơi 5, lần đầu đạt 3 sao được 3) và **kinh nghiệm**.
  Mỗi cấp tăng 2% máu và sát thương. Tiền và kim cương dùng để nâng cấp trong **Kỹ năng**.
- `Esc` hoặc `P` để tạm dừng.

## Chế độ đặc biệt

- **Sinh tồn**: địch kéo đến vô tận theo đợt (mỗi đợt thêm 2 lính, máu tăng 7%). Loại mạnh xuất hiện dần, xe địch từ
  đợt 7, xe tăng từ đợt 9, boss mỗi 10 đợt. Giữa các đợt có 7 giây nghỉ và rơi vật phẩm. Có bảng xếp hạng riêng.
- **Nhiệm vụ ngẫu nhiên**: `src/game/generator.ts` tạo bản đồ, vật cản, kẻ địch, mục tiêu và đợt tiếp viện từ một
  hạt giống. Màn chỉ được dùng khi qua `validateLevel` và kiểm tra A* (đi được tới mọi mục tiêu); nếu không, thử hạt giống khác.
  Độ khó (1 đến 5) theo số màn chiến dịch đã mở.
- **Thử thách hằng ngày**: màn ngẫu nhiên độ khó 4, hạt giống theo ngày nên mọi người chơi giống nhau.
  Lần đầu hoàn thành trong ngày được thêm 200 tiền và 3 kim cương.

## Huấn luyện, độ khó và cài đặt

- **Huấn luyện**: 7 bước (di chuyển, bắn, lựu đạn, pháo kích, hộp cứu thương, lên xe, lái xe). Người chơi mới
  được mời vào huấn luyện ở menu chính. Đội gần như không mất máu. Lần đầu hoàn thành được 100 tiền.
  Có thể chơi lại bất cứ lúc nào từ thẻ Huấn luyện ở màn chọn màn.
- **Độ khó** (chọn ở màn chọn màn hoặc Cài đặt):
  - Dễ: địch gây 60% sát thương, bắn chậm hơn, thưởng giảm 25%.
  - Thường: cân bằng.
  - Khó: địch gây 135% sát thương, nhanh hơn, thưởng tăng 40%, lính chết phải nghỉ 1 trận.
- **Rung** khi lính trúng đạn, có vụ nổ gần đội, lính hoặc boss chết, boss đổi giai đoạn và khi thua: bật hoặc tắt trong Cài đặt. Dùng Vibration API nên không có tác dụng
  trên iPhone (Safari không hỗ trợ).
- **Chế độ tay trái**: đổi joystick sang phải và các nút kỹ năng sang trái.

## Cài như ứng dụng (PWA)

Bản build có manifest và service worker (`vite-plugin-pwa`), lưu sẵn mã, model và biểu tượng để chơi khi mất mạng.
Service worker chỉ chạy ở bản build (`npm run build` rồi `npm run preview`) và cần https (hoặc localhost).
Bảng xếp hạng Firestore vẫn cần mạng; khi mất mạng điểm lưu trên máy.

Biểu tượng trong `public/icons/` được tạo bằng `node scripts/make-icons.mjs` (không cần thư viện ngoài).

## Ngoài trận

- **Doanh trại**: mỗi lính có tên, vai trò, trang phục, cấp và kinh nghiệm riêng (tối đa cấp 10, mỗi cấp +4% máu
  và sát thương). Lính sống sót qua trận được cộng kinh nghiệm. Lính đứng đầu danh sách được ra trận, số người theo
  quân số của màn. Tuyển thêm lính bằng tiền (tối đa 12). Ở độ khó Khó, lính chết trong trận phải nghỉ 1 trận.
- **Nhiệm vụ**: thưởng đăng nhập theo chuỗi 7 ngày (bỏ một ngày thì quay lại ngày 1), 3 nhiệm vụ hằng ngày
  đổi theo ngày trên máy, và 22 thành tích tự cộng kim cương khi đạt.
- **Cửa hàng**: 11 trang phục (7 trang phục mua bằng kim cương), đổi cho từng lính trong Doanh trại.

Ngày được lấy theo giờ trên máy, nên đổi giờ máy có thể nhận thưởng sớm. Mọi dữ liệu này lưu trong localStorage.

## Model 3D

Nhân vật, súng và đạo cụ lấy từ [Toon Shooter Game Kit](https://quaternius.com/packs/toonshootergamekit.html)
của Quaternius, giấy phép CC0 (xem `public/models/LICENSE.txt`). Cây dừa, bụi rậm, xe jeep, ổ súng và mặt đất
được dựng bằng code.

Bản GLB đã tối ưu (khoảng 3,4 MB) nằm sẵn trong `public/models/`. Để tạo lại từ file gốc:

```bash
npm run assets:fetch   # tải file glTF gốc vào assets-src/
npm run assets         # chuyển sang GLB, bỏ hoạt ảnh và súng không dùng
```

Nếu không tải được model (ví dụ thiếu file), game tự chuyển sang mô hình dựng bằng code.

## Cấu trúc

```
src/core/      vòng lặp cố định, toán, RNG, máy trạng thái màn hình
src/data/      dữ liệu màn chơi, kẻ địch, vũ khí, xe, kỹ năng
src/game/      logic game thuần (không phụ thuộc Three.js): world (trạng thái), nav (A*), hình học, chỉ số,
               roster (doanh trại), meta (nhiệm vụ, đăng nhập, thành tích, trang phục)
  systems/     movement, combat (ẩn nấp, vật cản phá được), enemyAI, pickups, objectives, spawner (tiếp viện),
               survival (sinh tồn), tutorial (huấn luyện)
src/engine/    Three.js: renderer, tải model (assets), dựng cảnh (scenery), mô hình dự phòng, hệ hạt, âm thanh
src/services/  lưu tiến trình (localStorage), bảng xếp hạng, rung
src/ui/        HUD, joystick, bản đồ nhỏ, biểu tượng SVG, menu, chuỗi tiếng Việt
scripts/       tải và tối ưu model, tạo biểu tượng PWA
tests/         kiểm thử Vitest
```

Logic game (`src/game/world.ts`) không dùng Three.js nên chạy và kiểm thử được trong Node. Renderer chỉ đọc trạng thái của `World` mỗi khung hình.

Thêm màn chơi mới: thêm một mục vào `src/data/levels.ts`. Hàm `validateLevel` (có kiểm thử) báo lỗi vị trí đặt sai hoặc mục tiêu thiếu.

## Bảng xếp hạng

Mặc định điểm lưu trên máy (localStorage). Để dùng bảng xếp hạng chung bằng Firestore:

1. Tạo project Firebase và bật Firestore.
2. Sao chép `.env.example` thành `.env`, điền `VITE_FIREBASE_PROJECT_ID` và `VITE_FIREBASE_API_KEY`.
3. Dán nội dung `firestore.rules` vào quy tắc Firestore. Quy tắc chỉ cho đọc và tạo bản ghi đúng kiểu, không cho sửa hoặc xóa.
   Điểm chiến dịch lưu ở collection `scores`, điểm Sinh tồn ở `survivalScores` (tách riêng để không cần chỉ mục ghép).

Điểm do trình duyệt gửi lên, nên không chống được gian lận có chủ ý. Nếu mất mạng, điểm vẫn được giữ trên máy.

## Đồ họa

- Chất lượng **Cao**: đổ bóng 2048px, khử răng cưa MSAA, bloom, tối viền (vignette) và tone mapping qua `EffectComposer`.
- Chất lượng **Thấp**: tắt bóng và hậu xử lý, giảm pixel ratio. Dùng cho điện thoại yếu.
- Mỗi màn có màu ánh sáng riêng (`theme.sun`, `theme.sunPower`, `theme.sky` trong `src/data/levels.ts`).

## Hạn chế đã biết

- Tìm đường A* dùng lưới 0,5 đơn vị với khoảng hở cho lính (0,45). Boss và xe to hơn vẫn dựa thêm vào
  việc vòng tránh tại chỗ, nên có thể chạm cạnh ở lối đi hẹp.
- Chưa kiểm tra trên thiết bị cảm ứng thật và chưa đo FPS trên điện thoại.
