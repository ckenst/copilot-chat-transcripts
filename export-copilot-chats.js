#!/usr/bin/env node

import fs from "fs";
import path from "path";
import os from "os";

const VSCODE_USER_DIR = path.join(
  os.homedir(),
  "Library/Application Support/Code/User"
);
const GLOBAL_SESSION_DIR = path.join(
  VSCODE_USER_DIR,
  "globalStorage",
  "emptyWindowChatSessions"
);
const WORKSPACE_STORAGE_ROOT = path.join(
  VSCODE_USER_DIR,
  "workspaceStorage"
);

const OUTPUT_DIR = path.join(process.cwd(), "copilot_chat_archive");
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

function collectSessionDirectories() {
  const dirs = [];

  if (fs.existsSync(GLOBAL_SESSION_DIR)) {
    dirs.push(GLOBAL_SESSION_DIR);
  }

  if (fs.existsSync(WORKSPACE_STORAGE_ROOT)) {
    const workspaces = fs.readdirSync(WORKSPACE_STORAGE_ROOT, {
      withFileTypes: true
    });

    for (const entry of workspaces) {
      if (!entry.isDirectory()) continue;

      const sessionDir = path.join(
        WORKSPACE_STORAGE_ROOT,
        entry.name,
        "emptyWindowChatSessions"
      );

      if (fs.existsSync(sessionDir)) {
        dirs.push(sessionDir);
      }
    }
  }

  return dirs;
}

function readSessionFile(filePath) {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw);
  } catch (error) {
    console.warn(`Skipping ${filePath}: ${error.message}`);
    return null;
  }
}

function extractUserText(message) {
  if (!message || typeof message !== "object") return "";

  if (typeof message.text === "string" && message.text.trim()) {
    return message.text.trim();
  }

  if (Array.isArray(message.parts)) {
    return message.parts
      .map(part => part?.text || part?.value || "")
      .filter(Boolean)
      .join("\n")
      .trim();
  }

  return "";
}

function extractResponseText(response) {
  if (!Array.isArray(response)) return "";

  return response
    .map(chunk =>
      typeof chunk?.value === "string"
        ? chunk.value.trim()
        : typeof chunk?.text === "string"
        ? chunk.text.trim()
        : ""
    )
    .filter(Boolean)
    .join("\n\n");
}

function formatMarkdown(session, sourcePath) {
  const lines = [];
  const sourceFile = path.basename(sourcePath);
  const sessionId = session.sessionId || sourceFile.replace(/\.json$/i, "");
  const created = session.creationDate || "unknown";

  lines.push("# Copilot Chat Archive\n");
  lines.push(`**Source File:** ${sourceFile}`);
  lines.push(`**Session ID:** ${sessionId}`);
  lines.push(`**Created:** ${created}`);
  lines.push(`**Exported:** ${new Date().toISOString()}\n`);
  lines.push("---\n");

  const requests = Array.isArray(session.requests) ? session.requests : [];

  requests.forEach((request, index) => {
    const userText = extractUserText(request.message);
    const responseText = extractResponseText(request.response);

    if (userText) {
      lines.push(`## USER (Turn ${index + 1})\n`);
      lines.push(userText);
      lines.push("\n");
    }

    if (responseText) {
      lines.push(`## COPILOT (Turn ${index + 1})\n`);
      lines.push(responseText);
      lines.push("\n");
    }
  });

  return lines.join("\n");
}

function exportSessionsFromDirectory(dirPath) {
  const files = fs.readdirSync(dirPath).filter(file => file.endsWith(".json"));
  let exported = 0;

  for (const file of files) {
    const absolutePath = path.join(dirPath, file);
    const session = readSessionFile(absolutePath);
    if (!session || !Array.isArray(session.requests) || !session.requests.length) {
      continue;
    }

    const markdown = formatMarkdown(session, absolutePath);
    const outputName = `${file.replace(/\.json$/i, "")}.md`;
    const outputPath = path.join(OUTPUT_DIR, outputName);
    fs.writeFileSync(outputPath, markdown, "utf8");
    exported += 1;
    console.log(`Exported ${outputName}`);
  }

  return exported;
}

function main() {
  const sessionDirs = collectSessionDirectories();

  if (!sessionDirs.length) {
    console.error("No Copilot chat session directories found");
    process.exit(1);
  }

  let total = 0;
  for (const dir of sessionDirs) {
    total += exportSessionsFromDirectory(dir);
  }

  if (!total) {
    console.warn("No chat sessions were exported. Are there any .json files yet?");
  }
}

main();
