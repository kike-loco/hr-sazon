const dgraphUrl = (process.env.DGRAPH_URL ?? "http://dgraph:8080").replace(/\/$/, "");
const grootPassword = process.env.DGRAPH_GROOT_PASSWORD ?? "password";
const webPassword = process.env.DGRAPH_WEB_PASSWORD ?? "hr-web-local";
const mastraPassword = process.env.DGRAPH_MASTRA_PASSWORD ?? "hr-mastra-local";
const waPassword = process.env.DGRAPH_WA_PASSWORD ?? "hr-wa-local";

const schema = `
Candidate.id: string @index(exact) .
Candidate.token: string @index(exact) .
Candidate.status: string @index(exact) .
Candidate.payload: string .
Job.id: string @index(exact) .
Job.title: string .
Job.jdUrl: string .
Job.contact: string .
Job.location: string .
Job.employmentType: string .
Job.notes: string .
Job.status: string @index(exact) .
Job.requiredFields: [string] .
Job.updatedAt: datetime .
GoogleCred.recruiterId: string @index(exact) .
GoogleCred.email: string .
GoogleCred.accessToken: string .
GoogleCred.storedAt: int .
GoogleCred.calendarId: string .
`.trim();

const gqlSchema = `
# DateTime is a Dgraph built-in scalar on Alpha.
type Job @withSubscription {
  id: String! @id
  title: String!
  jdUrl: String!
  contact: String!
  location: String
  employmentType: String
  notes: String
  status: String! @search(by: [hash])
  requiredFields: [String!]
  updatedAt: DateTime!
}

type Candidate @withSubscription {
  id: String! @id
  token: String! @search(by: [hash])
  status: String! @search(by: [hash])
  payload: String
}
`.trim();

/** Dgraph ACL: READ=4, WRITE=2, MODIFY=1 → full=7 */
const FULL = 7;

const predicates = [
  "Candidate.id",
  "Candidate.token",
  "Candidate.status",
  "Candidate.payload",
  "Job.id",
  "Job.title",
  "Job.jdUrl",
  "Job.contact",
  "Job.location",
  "Job.employmentType",
  "Job.notes",
  "Job.status",
  "Job.requiredFields",
  "Job.updatedAt",
  "GoogleCred.recruiterId",
  "GoogleCred.email",
  "GoogleCred.accessToken",
  "GoogleCred.storedAt",
  "GoogleCred.calendarId",
  "dgraph.type",
];

/** Groups and users must not share dgraph.xid values. */
const accounts = [
  { user: "hr-web", group: "acl-web", password: webPassword },
  { user: "hr-mastra", group: "acl-mastra", password: mastraPassword },
  { user: "hr-wa", group: "acl-wa", password: waPassword },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function login(userid, password) {
  const response = await fetch(`${dgraphUrl}/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userid, password }),
  });
  if (!response.ok) throw new Error(`login ${userid} ${response.status}`);
  const body = await response.json();
  const token = body?.data?.accessJWT ?? body?.accessJWT;
  if (!token) throw new Error(`login ${userid}: missing accessJWT`);
  return token;
}

async function admin(token, query) {
  const response = await fetch(`${dgraphUrl}/admin`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Dgraph-AccessToken": token,
    },
    body: JSON.stringify({ query }),
  });
  const body = await response.json();
  if (!response.ok || body.errors?.length) {
    throw new Error(`admin: ${JSON.stringify(body.errors ?? body)}`);
  }
  return body;
}

async function alter(token, body) {
  const response = await fetch(`${dgraphUrl}/alter`, {
    method: "POST",
    headers: {
      "content-type": "application/rdf",
      "X-Dgraph-AccessToken": token,
    },
    body,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`alter ${response.status}: ${text.slice(0, 200)}`);
  }
}

async function waitForAlpha() {
  for (let attempt = 1; attempt <= 60; attempt += 1) {
    try {
      const response = await fetch(`${dgraphUrl}/health`);
      if (response.ok || response.status === 200) return;
    } catch {
      // retry
    }
    await sleep(2000);
  }
  throw new Error("dgraph alpha not ready");
}

function rulesBlock() {
  return predicates.map((predicate) => `{ predicate: "${predicate}", permission: ${FULL} }`).join("\n");
}

async function ensureGroup(token, name) {
  const rules = rulesBlock();
  try {
    await admin(
      token,
      `mutation {
        addGroup(input: [{
          name: "${name}",
          rules: [${rules}]
        }]) {
          group { name }
        }
      }`,
    );
    console.log("acl group created", name);
  } catch (error) {
    const message = String(error?.message ?? error);
    if (/already exists|duplicate|Exists|xid/i.test(message)) {
      console.log("acl group exists", name);
      await admin(
        token,
        `mutation {
          updateGroup(input: {
            filter: { name: { eq: "${name}" } }
            set: { rules: [${rules}] }
          }) { group { name } }
        }`,
      );
      console.log("acl group rules refreshed", name);
      return;
    }
    throw error;
  }
}

async function ensureUser(token, name, password, group) {
  try {
    await admin(
      token,
      `mutation {
        addUser(input: [{ name: "${name}", password: "${password}", groups: [{ name: "${group}" }] }]) {
          user { name }
        }
      }`,
    );
    console.log("acl user created", name);
  } catch (error) {
    const message = String(error?.message ?? error);
    if (/already exists|duplicate|Exists|xid/i.test(message)) {
      console.log("acl user exists", name, "— resetting password + group");
      await admin(
        token,
        `mutation {
          updateUser(input: {
            filter: { name: { eq: "${name}" } }
            set: { password: "${password}", groups: [{ name: "${group}" }] }
          }) { user { name } }
        }`,
      );
      console.log("acl user updated", name);
      return;
    }
    throw error;
  }
}

async function verifyLogins() {
  for (const account of accounts) {
    await login(account.user, account.password);
    console.log("acl login ok", account.user);
  }
}

async function main() {
  console.log("acl-init waiting for", dgraphUrl);
  await waitForAlpha();
  let token;
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    try {
      token = await login("groot", grootPassword);
      break;
    } catch (error) {
      console.log("acl-init login retry", attempt, String(error?.message ?? error).slice(0, 120));
      await sleep(2000);
    }
  }
  if (!token) throw new Error("could not login as groot");

  await alter(token, schema);
  console.log("schema applied");

  for (const account of accounts) {
    await ensureGroup(token, account.group);
  }
  for (const account of accounts) {
    await ensureUser(token, account.user, account.password, account.group);
  }

  await updateGqlSchema(token);
  await verifyLogins();
  console.log("acl-init done");
}

async function updateGqlSchema(token) {
  const escaped = JSON.stringify(gqlSchema);
  try {
    await admin(
      token,
      `mutation {
        updateGQLSchema(input: { set: { schema: ${escaped} } }) {
          gqlSchema { schema generatedSchema }
        }
      }`,
    );
    console.log("graphql schema applied");
  } catch (error) {
    console.error("graphql schema failed", String(error?.message ?? error).slice(0, 240));
    throw error;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
