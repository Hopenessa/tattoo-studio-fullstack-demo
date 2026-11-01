export async function startTelegramWithRetry(
  bot,
  {
    wait = () =>
      new Promise((resolve) => {
        setTimeout(resolve, 30000).unref();
      }),
    onError = () =>
      console.error(
        "Telegram startup interrupted; retrying in 30 seconds. Check connectivity and bot configuration.",
      ),
  } = {},
) {
  while (true) {
    try {
      await bot.start();
      return;
    } catch {
      onError();
      if (bot.status().connected) return;
      await wait();
    }
  }
}
