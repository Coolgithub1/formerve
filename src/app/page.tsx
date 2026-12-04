import Link from "next/link";

// Landing page. TODO: real copy and visuals.
export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6">
      <h1 className="text-5xl font-bold">ScrollMi</h1>
      <p className="opacity-70">
        Like or dislike reels until we know you. Watch your four-letter type take shape.
      </p>
      <Link href="/feed" className="rounded-full bg-white px-6 py-3 font-semibold text-black">
        Start
      </Link>
    </main>
  );
}
