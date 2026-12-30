import dotenv from "dotenv";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
  path: path.resolve(__dirname, "../.env"),
});

async function test() {
  try {
    const directory = path.resolve(__dirname, "../data/policies");
    const files = await fs.readdir(directory);

    const texts = [];

    for (const file of files) {
      if (!file.endsWith(".txt")) continue;

      const content = await fs.readFile(
        path.join(directory, file),
        "utf-8"
      );

      if (content.trim()) texts.push(content);
    }

    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 1000,
      chunkOverlap: 200,
    });

    const chunks = await splitter.createDocuments(texts);

    console.log("Total chunks:", chunks.length);

    const embeddings = new GoogleGenerativeAIEmbeddings({
      apiKey: process.env.GOOGLE_API_KEY,
      model: "gemini-embedding-001",
      outputDimensionality: 3072,
      taskType: "RETRIEVAL_DOCUMENT",
      maxConcurrency: 2,
      maxRetries: 5,
    });

    // Test the first actual 50 policy chunks
    const batch = chunks.slice(0, 50);

    console.log("Generating embeddings for 50 policy chunks...");

    const vectors = await embeddings.embedDocuments(
      batch.map((chunk) => chunk.pageContent)
    );

    console.log("Vectors received:", vectors.length);

    vectors.forEach((vector, index) => {
      if (!vector || vector.length !== 3072) {
        console.error("Invalid vector at:", index);
      }
    });

    console.log(
      "Valid vectors:",
      vectors.filter(
        (v) => v?.length === 3072
      ).length
    );

  } catch (error) {
    console.error("Test failed:", error);
  }
}

await test();