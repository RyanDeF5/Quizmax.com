import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { outputFiles } = await build({
  stdin: {
    resolveDir: process.cwd(),
    loader: "jsx",
    contents: `import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import App from './src/App.jsx';import {StudyContext} from './src/store.jsx';import {seedSets,seedFolders} from './src/seed.js';
export const render=(path)=>{globalThis.location={hash:'#'+path};globalThis.window={innerWidth:1440};const stub={list:k=>k==='sets'?seedSets:k==='folders'?seedFolders.map(name=>({name})):[],get:(k,id)=>k==='sets'?seedSets.find(s=>s.id===id):undefined,change:()=>{},notify:()=>{}};return renderToStaticMarkup(<StudyContext.Provider value={stub}><App/></StudyContext.Provider>);};
`,
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  packages: "external",
  loader: { ".css": "empty" },
  jsx: "automatic",
});
const mod = { exports: {} };
new Function("module", "require", outputFiles[0].text)(mod, require);
const screens = {
  "/home": "Your flashcard sets",
  "/create": "Create a new flashcard set",
  "/set/greek-pronouns": "Greek Pronouns",
  "/edit/greek-pronouns": "Edit flashcard set",
  "/learn/greek-pronouns": "Learn",
  "/test/greek-pronouns": "Set up your test",
  "/groups": "Start a group challenge",
  "/games": "Charms",
  "/match/greek-pronouns": "How to play",
  "/blocks/greek-pronouns": "Clear full rows",
  "/charms/greek-pronouns": "Swap neighboring charms",
  "/folders": "Greek Study",
  "/guides": "Create a study guide",
  "/podcasts": "Make a podcast",
  "/tests": "Create a practice test",
  "/lecture": "Record or upload a lecture",
  "/solutions": "Greek Grammar Workbook",
  "/flashcards": "Greek Pronouns",
  "/activities": "Activity",
  "/folder/Greek Study": "Add sets",
  "/folder/Missing": "Folder not found",
  "/settings": "ElevenLabs",
  "/settings/ai": "Smart grading",
  "/create/ai": "Create with AI",
  "/notifications": "Notifications",
  "/set/missing": "Page unavailable",
};
for (const [path, label] of Object.entries(screens))
  test("renders " + path, () =>
    assert.ok(mod.exports.render(path).includes(label)),
  );
