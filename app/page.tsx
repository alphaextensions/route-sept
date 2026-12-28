import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-5 px-5 py-12">
      <h1 className="text-5xl sm:text-6xl">
        Your road to <span className="whitespace-nowrap text-maple">NCLC 7</span>
      </h1>
      <p className="text-xl">Preparation for TCF Canada.</p>
      <p className="text-muted">
        Start with a short listening test: 12 questions at the pace of the real exam, then an estimate of your level.
      </p>
      <div className="flex gap-3 max-sm:flex-col">
        <Link href="/practice/listening" className="btn">
          Take the listening test
        </Link>
        <Link href="/progress" className="btn btn-quiet">
          Your progress
        </Link>
      </div>
    </main>
  );
}
