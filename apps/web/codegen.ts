import type { CodegenConfig } from "@graphql-codegen/cli";

const config: CodegenConfig = {
  schema: "graphql/schema.codegen.graphql",
  documents: ["graphql/operations/**/*.graphql"],
  generates: {
    "graphql/generated/graphql.ts": {
      plugins: ["typescript", "typescript-operations", "typed-document-node"],
      config: {
        avoidOptionals: false,
        enumsAsTypes: true,
        skipTypename: false,
        documentMode: "graphQLTag",
      },
    },
  },
  ignoreNoDocuments: false,
};

export default config;
