import "dotenv/config";
import { GoogleGenAI } from "@google/genai";
import fs from "node:fs";
import path from "node:path";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error("Erro: GEMINI_API_KEY não encontrada no arquivo .env");
  process.exit(1);
}

const prompt = process.argv.slice(2).join(" ") || "A minimalist modern developer portfolio hero illustration, dark theme, subtle glowing accents";

const ai = new GoogleGenAI({ apiKey });

async function main() {
  console.log(`Gerando imagem para: "${prompt}"...`);

  const response = await ai.models.generateImages({
    model: "imagen-3.0-generate-002",
    prompt,
    config: {
      numberOfImages: 1,
      aspectRatio: "16:9",
    },
  });

  const outDir = path.resolve("output");
  fs.mkdirSync(outDir, { recursive: true });

  const filePath = path.join(outDir, `image-${Date.now()}.png`);
  const imageBytes = response.generatedImages?.[0]?.image?.imageBytes;
  if (!imageBytes) {
    throw new Error("Nenhuma imagem retornada pela API.");
  }

  fs.writeFileSync(filePath, Buffer.from(imageBytes, "base64"));
  console.log(`Imagem salva em: ${filePath}`);
}

main().catch((err) => {
  console.error("Erro ao gerar imagem:", err.message || err);
  process.exit(1);
});
