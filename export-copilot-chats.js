#!/usr/bin/env node

import fs from "fs";
import path from "path";
import os from "os";

const VSCODE_USER_DIR = path.join(
  os.homedir(),
  "Library/Application Support/Code/User"
);
const GLOBAL_STORAGE_DIR = path.join(VSCODE_USER_DIR, "globalStorage");
const WORKSPACE_STORAGE_ROOT = path.join(
  VSCODE_USER_DIR,
  "workspaceStorage"
);
const SESSION_DIR_NAMES = ["emptyWindowChatSessions", "chatSessions"];

const OUTPUT_DIR = path.join(process.cwd(), "copilot_chat_archive");
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

function decodeFileUri(value) {
  if (typeof value !== "string" || !value) return null;

  if (value.startsWith("file://")) {
    try {
      const url = new URL(value);
      return decodeURIComponent(url.pathname);
    } catch {
      return value.replace(/^file:\/\//, "");
    }
  }

  return value;
}

function readWorkspaceInfo(workspaceDir) {
  const metadataPath = path.join(workspaceDir, "workspace.json");
  if (!fs.existsSync(metadataPath)) return null;

  try {
    const metadata = JSON.parse(fs.readFileSync(metadataPath, "utf8"));
    const folderUri = metadata.folder || metadata.workspace || null;
    if (!folderUri) return null;

    return {
      folderUri,
      folderPath: decodeFileUri(folderUri)
    };
  } catch {
    return null;
  }
}

function collectSessionDirectories() {
  const dirs = [];

  for (const name of SESSION_DIR_NAMES) {
    const candidate = path.join(GLOBAL_STORAGE_DIR, name);
    if (fs.existsSync(candidate)) {
      dirs.push({ dirPath: candidate, scope: "global" });
    }
  }

  if (!fs.existsSync(WORKSPACE_STORAGE_ROOT)) {
    return dirs;
  }

  const workspaces = fs.readdirSync(WORKSPACE_STORAGE_ROOT, {
    withFileTypes: true
  });

  for (const entry of workspaces) {
    if (!entry.isDirectory()) continue;
    const workspaceDir = path.join(WORKSPACE_STORAGE_ROOT, entry.name);
    const workspaceInfo = readWorkspaceInfo(workspaceDir);

    for (const name of SESSION_DIR_NAMES) {
      const candidate = path.join(workspaceDir, name);
      if (fs.existsSync(candidate)) {
        dirs.push({
          dirPath: candidate,
          scope: "workspace",
          workspaceId: entry.name,
          workspacePath: workspaceInfo?.folderPath || null,
          workspaceUri: workspaceInfo?.folderUri || null
        });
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
  const chunks = Array.isArray(response)
    ? response
    : response
    ? [response]
    : [];

  return chunks
    .map(chunk => {
      if (!chunk || typeof chunk !== "object") return "";
      if (typeof chunk.value === "string" && chunk.value.trim()) {
        return chunk.value.trim();
      }
      if (typeof chunk.text === "string" && chunk.text.trim()) {
        return chunk.text.trim();
      }
      if (Array.isArray(chunk.contents)) {
        return chunk.contents
          .map(item => (typeof item?.text === "string" ? item.text.trim() : ""))
          .filter(Boolean)
          .join("\n");
      }
      return "";
    })
    .filter(Boolean)
    .join("\n\n");
}

function formatMarkdown(session, sourcePath, context = {}) {
  const lines = [];
  const sourceFile = path.basename(sourcePath);
  const sessionId = session.sessionId || sourceFile.replace(/\.json$/i, "");
  const created = session.creationDate || "unknown";

  lines.push("# Copilot Chat Archive\n");
  lines.push(`**Source File:** ${sourceFile}`);
  lines.push(`**Session ID:** ${sessionId}`);
  lines.push(`**Created:** ${created}`);
  if (context.scope) {
    lines.push(`**Scope:** ${context.scope}`);
  }
  if (context.workspacePath) {
    lines.push(`**Workspace Folder:** ${context.workspacePath}`);
  } else if (context.workspaceId) {
    lines.push(`**Workspace ID:** ${context.workspaceId}`);
  }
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

function buildOutputName(fileName, context) {
  const base = fileName.replace(/\.json$/i, "");
  if (context.scope === "workspace" && context.workspaceId) {
    return `${context.workspaceId}-${base}.md`;
  }
  return `${base}.md`;
}

function exportSessionsFromDirectory(context) {
  const files = fs
    .readdirSync(context.dirPath)
    .filter(file => file.endsWith(".json"));
  let exported = 0;

  for (const file of files) {
    const absolutePath = path.join(context.dirPath, file);
    const session = readSessionFile(absolutePath);
    if (!session || !Array.isArray(session.requests) || !session.requests.length) {
      continue;
    }

    const markdown = formatMarkdown(session, absolutePath, context);
    const outputName = buildOutputName(file, context);
    const outputPath = path.join(OUTPUT_DIR, outputName);
    fs.writeFileSync(outputPath, markdown, "utf8");
    exported += 1;
    const locationLabel =
      context.workspacePath || context.workspaceId || context.scope || "unknown";
    console.log(`Exported ${outputName} (${locationLabel})`);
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
  for (const entry of sessionDirs) {
    total += exportSessionsFromDirectory(entry);
  }

  if (!total) {
    console.warn("No chat sessions were exported. Are there any .json files yet?");
  }
}

main();
