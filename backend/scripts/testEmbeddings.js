``
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
  path: path.resolve(__dirname, "../.env"),
});

async function test() {
  try {
    console.log("Testing Gemini embeddings...\n");

    if (!process.env.GOOGLE_API_KEY) {
      throw new Error("GOOGLE_API_KEY is missing");
    }

    const embeddings = new GoogleGenerativeAIEmbeddings({
      apiKey: process.env.GOOGLE_API_KEY,
      model: "gemini-embedding-001",
      outputDimensionality: 3072,
      taskType: "RETRIEVAL_DOCUMENT",
      maxConcurrency: 2,
      maxRetries: 3,
    });

    // Test 1: Single query embedding
    console.log("TEST 1: embedQuery");

    const queryVector = await embeddings.embedQuery(
      "Government scholarship eligibility rules"
    );

    console.log("Query dimensions:", queryVector.length);

    if (queryVector.length === 0) {
      throw new Error("Query embedding is empty");
    }

    // Test 2: Multiple document embeddings
    console.log("\nTEST 2: embedDocuments");

    const texts = [
      "Scholarship eligibility criteria for students.",
      "Electricity complaint registration procedure.",
      "Government grievance redressal policy.",
    ];

    const documentVectors = await embeddings.embedDocuments(texts);

    console.log("Documents:", documentVectors.length);

    documentVectors.forEach((vector, index) => {
      console.log(
        `Document ${index + 1}: ${vector.length} dimensions`
      );

      if (
        vector.length !== 3072 ||
        vector.some((value) => !Number.isFinite(value))
      ) {
        throw new Error(
          `Invalid embedding at document ${index + 1}`
        );
      }
    });

    console.log("\nSUCCESS: Gemini embeddings are working!");

  } catch (error) {
    console.error("\nEMBEDDING TEST FAILED:");
    console.error(error.message);
  }
}

await test();
