import ts from "typescript-eslint";
export default [
  {
    files: ["rules/**/*.ts", "examples/**/*.ts", "diagnostics/**/*.ts"],
    languageOptions: {
      parser: ts.parser,
      parserOptions: { project: "./tsconfig.json", tsconfigRootDir: import.meta.dirname },
    },
    plugins: { "@typescript-eslint": ts.plugin },
    rules: {
      "@typescript-eslint/strict-boolean-expressions": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector: "BinaryExpression[operator=/^(===|!==|==|!=|<|>|<=|>=)$/]",
          message: "Use DSL predicates. Keep build-time comparisons in helpers outside rules/.",
        },
      ],
    },
  },
];
