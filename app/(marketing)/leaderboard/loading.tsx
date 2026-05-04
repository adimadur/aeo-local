export default function LeaderboardLoading() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-white">
      <div
        className="h-12 w-12 rounded-full border-4 border-t-transparent animate-spin"
        style={{ borderColor: "#e7e5e4", borderTopColor: "#d97757" }}
        aria-label="Loading leaderboard"
      />
    </main>
  );
}
