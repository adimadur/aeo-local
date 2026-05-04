export default function OnboardingLoading() {
  return (
    <main className="min-h-[100dvh] bg-zinc-50/80 flex">
      {/* Left panel */}
      <div className="w-full lg:w-[55%] flex flex-col items-center justify-center px-8 lg:px-16 py-8">
        {/* Logo */}
        <div className="flex items-center gap-2 mb-12">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-sm font-bold text-white">
            C
          </div>
          <span className="text-base font-semibold text-zinc-900 tracking-tight">
            codepup.ai
          </span>
        </div>

        {/* Animated loader */}
        <div className="flex flex-col items-center gap-6">
          <div className="relative">
            <div className="h-16 w-16 rounded-2xl bg-zinc-900 flex items-center justify-center">
              <svg
                className="h-8 w-8 text-white animate-pulse"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z"
                />
              </svg>
            </div>
            <div
              className="absolute inset-0 rounded-2xl border-2 border-zinc-900/30 animate-ping"
              style={{ animationDuration: "1.5s" }}
            />
          </div>

          <div className="text-center">
            <p className="text-sm font-medium text-zinc-700">
              Setting up your workspace
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              This only takes a moment...
            </p>
          </div>

          {/* Animated dots */}
          <div className="flex gap-1.5">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-1.5 w-1.5 rounded-full bg-zinc-400 animate-bounce"
                style={{ animationDelay: `${i * 150}ms` }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Right panel — matches the onboarding right panel style */}
      <div className="hidden lg:flex w-[45%] bg-zinc-100/50 border-l border-zinc-200 items-center justify-center p-12">
        <div className="flex flex-col items-center gap-6 text-center animate-pulse">
          <div className="h-32 w-32 rounded-3xl bg-zinc-200" />
          <div className="space-y-2">
            <div className="h-5 w-40 rounded bg-zinc-200 mx-auto" />
            <div className="h-3 w-56 rounded bg-zinc-100 mx-auto" />
          </div>
        </div>
      </div>
    </main>
  );
}
