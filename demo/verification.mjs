export function createDemoVerification() {
  return {
    config: () => ({ demo: true }),
    async verify(token) {
      if (token !== "demo-human-confirmed")
        throw Object.assign(Error("Check the local demo verification box."), {
          status: 400,
        });
    },
  };
}
