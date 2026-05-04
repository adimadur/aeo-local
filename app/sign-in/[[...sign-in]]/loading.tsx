export default function SignInLoading() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-zinc-50">
      <div className="flex flex-col items-center gap-4">
        <div className="h-10 w-10 rounded-xl bg-zinc-900 flex items-center justify-center">
          <svg
            className="h-5 w-5 text-white animate-pulse"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z"
            />
          </svg>
        </div>
        <div className="flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-1.5 w-1.5 rounded-full bg-zinc-300 animate-bounce"
              style={{ animationDelay: `${i * 150}ms` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
