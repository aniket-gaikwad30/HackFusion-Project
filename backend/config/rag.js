
import dotenv from "dotenv";
import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";
import { QdrantVectorStore } from "@langchain/qdrant";
import { QdrantClient } from "@qdrant/js-client-rest";

import path from "path";
import { fileURLToPath } from "url";

const __ragEnvPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env");
dotenv.config({ path: __ragEnvPath });

const COLLECTION_NAME =
  process.env.QDRANT_COLLECTION || "grievances";

let vectorStore;

export async function initializeRAG() {
  if (vectorStore) return vectorStore;

  if (!process.env.GOOGLE_API_KEY) {
    throw new Error("GOOGLE_API_KEY is missing");
  }

  if (!process.env.QDRANT_URL) {
    throw new Error("QDRANT_URL is missing");
  }

  const embeddings = new GoogleGenerativeAIEmbeddings({
    apiKey: process.env.GOOGLE_API_KEY,
    model: "gemini-embedding-001",
    outputDimensionality: 3072,
  });

  const client = new QdrantClient({
    url: process.env.QDRANT_URL,
    port: 443,
    https: true,
    timeout: 30000,
  });

  console.log("Checking Qdrant connection...");

  const collections = await client.getCollections();

  console.log(
    "Qdrant connected. Collections:",
    collections.collections.map((c) => c.name)
  );

  vectorStore = await QdrantVectorStore.fromExistingCollection(
    embeddings,
    {
      client,
      collectionName: COLLECTION_NAME,
    }
  );

  console.log("RAG initialized successfully!");

  return vectorStore;
}

export async function retrieveDocuments(query, limit = 4) {
  if (!vectorStore) {
    throw new Error("RAG has not been initialized");
  }

  if (!query?.trim()) return [];

  const results = await vectorStore.similaritySearchWithScore(
    query,
    limit
  );

  return results.map(([doc, score]) => ({
    text: doc.pageContent,
    metadata: doc.metadata,
    score,
  }));
}

export function getVectorStore() {
  if (!vectorStore) {
    throw new Error("Vector store is not initialized");
  }

  return vectorStore;
}
