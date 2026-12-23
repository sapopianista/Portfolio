import "dotenv/config";
import { GoogleGenAI } from "@google/genai";
import fs from "node:fs";
import path from "node:path";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error("Erro: GEMINI_API_KEY não encontrada no arquivo .env");
  process.exit(1);
}

const prompt = process.argv.slice(2).join(" ") || "A smooth cinematic camera pan over a sleek futuristic workspace, soft ambient lighting";

const ai = new GoogleGenAI({ apiKey });

async function main() {
  console.log(`Iniciando geração de vídeo para: "${prompt}"...`);

  let operation = await ai.models.generateVideos({
    model: "veo-2.0-generate-001",
    prompt,
    config: {
      aspectRatio: "16:9",
      durationSeconds: 5,
    },
  });

  while (!operation.done) {
    console.log("Aguardando geração do vídeo...");
    await new Promise((resolve) => setTimeout(resolve, 10000));
    operation = await ai.operations.getVideosOperation({ operation });
  }

  const video = operation.response?.generatedVideos?.[0]?.video;
  if (!video) {
    throw new Error("Nenhum vídeo retornado pela API.");
  }

  const outDir = path.resolve("output");
  fs.mkdirSync(outDir, { recursive: true });

  const filePath = path.join(outDir, `video-${Date.now()}.mp4`);
  await ai.files.download({ file: video, downloadPath: filePath });
  console.log(`Vídeo salvo em: ${filePath}`);
}

main().catch((err) => {
  console.error("Erro ao gerar vídeo:", err.message || err);
  process.exit(1);
});
