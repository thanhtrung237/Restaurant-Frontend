import { Camera, ScanLine } from "lucide-react"

export default function CustomerLandingPage() {
  return (
    <main
      lang="vi"
      className="grid min-h-dvh grid-rows-[auto_1fr] bg-[#fffcf8] text-[#2c1c17] md:grid-cols-[44%_56%] md:grid-rows-1"
    >
      <div
        aria-hidden="true"
        className="relative isolate grid min-h-[clamp(11rem,30svh,20rem)] place-items-center overflow-hidden bg-[radial-gradient(ellipse_at_52%_42%,#a83d26,#63261c_65%,#3a1713)] text-[#fff4e7]"
      >
        <div className="absolute -z-10 aspect-square w-[62%] max-w-[25rem] rounded-full border border-white/15 shadow-[0_0_0_24px_#ffffff08,0_0_0_50px_#ffffff05]" />
        <ScanLine
          className="size-[clamp(5.5rem,16vw,13rem)] drop-shadow-[0_8px_16px_#32140f66]"
          strokeWidth={1.15}
        />
      </div>
      <div className="flex min-w-0 flex-col justify-center px-6 py-8 sm:px-12 md:px-[clamp(2rem,5vw,7rem)] md:py-16">
        <div className="flex items-center gap-3 text-sm font-semibold">
          <img src="/tt-pos-favicon.png" alt="" width={112} height={112} className="size-11" />
          <span>T&amp;T POS</span>
        </div>
        <h1 className="mt-6 max-w-[13em] text-[clamp(2rem,4.4vw,4.5rem)] leading-[1.13] font-bold tracking-tight text-balance md:mt-8">
          Quét mã QR tại bàn để gọi món
        </h1>
        <p className="mt-4 max-w-lg leading-relaxed text-[#634d43] lg:text-lg">
          Quét mã của bàn bạn đang ngồi để xem thực đơn và gửi món cho nhà hàng.
        </p>

        <div className="mt-7 flex max-w-lg items-start gap-3 border-t border-[#e6d9cb] pt-5 md:mt-9">
          <Camera aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-[#922e1b]" />
          <div>
            <p className="font-semibold">Mở camera điện thoại</p>
            <p className="mt-1 text-sm leading-relaxed text-[#634d43]">
              Hướng camera vào mã QR trên bàn, rồi chạm vào đường dẫn hiện trên màn hình.
            </p>
          </div>
        </div>
        <p className="mt-5 max-w-lg text-sm leading-relaxed text-[#634d43]">
          Nếu không thấy mã QR hoặc quét không được, hãy nhờ nhân viên nhà hàng hỗ trợ.
        </p>
      </div>
    </main>
  )
}
