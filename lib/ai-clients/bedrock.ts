import { AnthropicBedrock } from "@anthropic-ai/bedrock-sdk";
import { ensureLocalEnvOverride } from "./env-override";

export function createBedrockClient(): AnthropicBedrock {
  ensureLocalEnvOverride();
  // Credentials and region are read from the AWS credential provider chain:
  //   AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_SESSION_TOKEN
  // (or ~/.aws/credentials, IAM role, etc. — see AWS SDK docs).
  return new AnthropicBedrock();
}

export const BEDROCK_MODELS = {
  sonnet4:
    process.env.BEDROCK_MODEL_SONNET4 ??
    "global.anthropic.claude-sonnet-4-5-20250929-v1:0",
  haiku45:
    process.env.BEDROCK_MODEL_HAIKU45 ??
    "global.anthropic.claude-haiku-4-5-20251001-v1:0",
} as const;
