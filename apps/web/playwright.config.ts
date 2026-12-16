import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:3010" },
  webServer: {
    command: "bash scripts/e2e-web-server.sh",
    url: "http://127.0.0.1:3010/login",
    reuseExistingServer: false,
    env: {
      STORE_PATH: "data/e2e-store.json",
      DGRAPH_URL: "",
      PYTHON_API_URL: "",
      PUBLIC_ORIGIN: "https://hr.raggen.ai",
      E2E_AUTH: "1",
      FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
      FIREBASE_STORAGE_EMULATOR_HOST: "127.0.0.1:9199",
      FIREBASE_STORAGE_BUCKET: "hr-challenge-hr.appspot.com",
      FIREBASE_PROJECT_ID: "hr-challenge-hr",
      NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
      NEXT_PUBLIC_FIREBASE_STORAGE_EMULATOR_HOST: "127.0.0.1:9199",
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: "hr-challenge-hr",
      WHATSAPP_BRIDGE_URL: "http://127.0.0.1:18088",
      WHATSAPP_BRIDGE_TOKEN: "local-wa-bridge",
      E2E_WA_MOCK_PORT: "18088",
      NEXT_PUBLIC_ALLOW_WA_SIMULATE: "1",
      LANGGRAPH_PUBLIC_URL: "http://127.0.0.1:4111",
      LANGGRAPH_STUDIO_URL: "https://smith.langchain.com/studio",
    },
  },
});
