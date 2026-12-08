import React, { useState } from "react";
import { useStudy } from "./store.jsx";
import { Button, Confirm, Icon, Modal } from "./ui.jsx";
import { go, id, routeFor } from "./core.js";
import { ImportDialog, exportSet } from "./transfer.jsx";

// Folder and set actions shared by menus across the app. Returns menu builders
// plus the dialogs they open; render `dialogs` once in the calling component.
export function useLibraryActions() {
  const { list, change, notify } = useStudy(),
    sets = list("sets"),
    folders = list("folders"),
    [dialog, setDialog] = useState(null),
    [name, setName] = useState(""),
    [error, setError] = useState("");
  const open = (kind, target) => {
    setError("");
    setName(kind === "renameFolder" ? target.name : "");
    setDialog({ kind, target });
  };
  const closeDialog = () => setDialog(null);
  const taken = (value, except) =>
    folders.some(
      (f) =>
        f.name !== except && f.name.toLowerCase() === value.toLowerCase(),
    );
  function createFolder(value) {
    const clean = value.trim();
    if (!clean) return null;
    if (taken(clean)) {
      setError("A folder with that name already exists.");
      return null;
    }
    change("folders", clean, { name: clean });
    return clean;
  }
  function renameFolder(folder, value) {
    const clean = value.trim();
    if (!clean || clean === folder.name) return closeDialog();
    if (taken(clean, folder.name))
      return setError("A folder with that name already exists.");
    change("folders", clean, { ...folder, name: clean });
    change("folders", folder.name, null);
    sets
      .filter((s) => s.folder === folder.name)
      .forEach((s) => change("sets", s.id, { ...s, folder: clean }));
    if (decodeURIComponent(location.hash).endsWith("/folder/" + folder.name))
      go(routeFor("folder", clean));
    notify("Folder renamed.");
    closeDialog();
  }
  function deleteFolder(folder) {
    sets
      .filter((s) => s.folder === folder.name)
      .forEach((s) => change("sets", s.id, { ...s, folder: "" }));
    change("folders", folder.name, null);
    if (decodeURIComponent(location.hash).endsWith("/folder/" + folder.name))
      go("/folders");
    notify("Folder deleted. Its sets are still in your library.");
  }
  function deleteSet(set) {
    change("sets", set.id, null);
    change("drafts", set.id, null);
    change("recent", set.id, null);
    if (location.hash.includes(set.id)) go("/flashcards");
    notify("Set deleted.");
  }
  function copySet(set) {
    const copy = {
      ...structuredClone(set),
      id: id(),
      title: set.title + " (copy)",
    };
    copy.cards = copy.cards.map((c) => ({ ...c, id: id() }));
    if (copy.diagram)
      copy.diagram.points = copy.diagram.points
        .map((p) => {
          const at = set.cards.findIndex((c) => c.id === p.id);
          return at < 0 ? null : { ...p, id: copy.cards[at].id };
        })
        .filter(Boolean);
    change("sets", copy.id, copy);
    go("/set/" + copy.id);
  }
  function moveSet(set, folder) {
    change("sets", set.id, { ...set, folder });
    notify(folder ? "Moved to " + folder + "." : "Removed from folder.");
    closeDialog();
  }
  const folderMenu = (f) => [
    { label: "Open folder", icon: "folder", onClick: () => go(routeFor("folder", f.name)) },
    { label: "Add or remove sets", icon: "cards", onClick: () => open("manage", f) },
    {
      label: f.pinned === false ? "Pin to sidebar" : "Unpin from sidebar",
      icon: "pin",
      onClick: () => change("folders", f.name, { ...f, pinned: f.pinned === false }),
    },
    { label: "Rename", icon: "edit", onClick: () => open("renameFolder", f) },
    "divider",
    { label: "Delete folder", icon: "trash", danger: true, onClick: () => open("deleteFolder", f) },
  ];
  const setMenu = (s, { hideRecent } = {}) => [
    { label: "Flashcards", icon: "cards", onClick: () => go("/set/" + s.id) },
    { label: "Learn", icon: "target", onClick: () => go("/learn/" + s.id) },
    { label: "Test", icon: "test", onClick: () => go("/test/" + s.id) },
    { label: "Match", icon: "games", onClick: () => go("/match/" + s.id) },
    "divider",
    { label: "Edit", icon: "edit", onClick: () => go("/edit/" + s.id) },
    { label: s.folder ? "Move to another folder" : "Add to folder", icon: "move", onClick: () => open("move", s) },
    { label: "Make a copy", icon: "copy", onClick: () => copySet(s) },
    { label: "Export…", icon: "download", onClick: () => open("export", s) },
    { label: "Import terms…", icon: "upload", onClick: () => open("import", s) },
    hideRecent && { label: "Remove from recents", icon: "hide", onClick: () => change("recent", s.id, null) },
    "divider",
    { label: "Delete set", icon: "trash", danger: true, onClick: () => open("deleteSet", s) },
  ];
  const target = dialog?.target;
  const dialogs = dialog && (
    <>
      {dialog.kind === "deleteFolder" && (
        <Confirm
          title={"Delete “" + target.name + "”?"}
          body={
            "The folder is removed. Its " +
            sets.filter((s) => s.folder === target.name).length +
            " sets stay in your library."
          }
          action="Delete folder"
          onConfirm={() => deleteFolder(target)}
          close={closeDialog}
        />
      )}
      {dialog.kind === "deleteSet" && (
        <Confirm
          title={"Delete “" + target.title + "”?"}
          body="This removes the set and its cards from your library. Export it first if you may want it back."
          action="Delete set"
          onConfirm={() => deleteSet(target)}
          close={closeDialog}
        />
      )}
      {(dialog.kind === "renameFolder" || dialog.kind === "newFolder") && (
        <Modal
          title={dialog.kind === "newFolder" ? "New folder" : "Rename folder"}
          close={closeDialog}
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (dialog.kind === "renameFolder") return renameFolder(target, name);
              const made = createFolder(name);
              if (made) {
                if (target?.id) change("sets", target.id, { ...target, folder: made });
                closeDialog();
                if (!target?.id) go(routeFor("folder", made));
              }
            }}
          >
            <label className="form-label">
              Folder name
              <input
                autoFocus
                value={name}
                placeholder="e.g. Greek Study"
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
                }}
              />
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="row end">
              <Button type="button" onClick={closeDialog}>Cancel</Button>
              <Button kind="primary" disabled={!name.trim()}>
                {dialog.kind === "newFolder" ? "Create folder" : "Save"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {dialog.kind === "move" && (
        <Modal title={"Move “" + target.title + "”"} close={closeDialog}>
          <div className="choice-list">
            {[{ name: "" }, ...folders].map((f) => (
              <button
                key={f.name || "none"}
                className={"choice " + ((target.folder || "") === f.name ? "on" : "")}
                onClick={() => moveSet(target, f.name)}
              >
                <Icon name={f.name ? "folder" : "close"} />
                <span>{f.name || "No folder"}</span>
                {(target.folder || "") === f.name && <Icon name="check" />}
              </button>
            ))}
          </div>
          <Button icon="plus" onClick={() => open("newFolder", target)}>
            New folder
          </Button>
        </Modal>
      )}
      {dialog.kind === "import" && (
        <ImportDialog set={sets.find((s) => s.id === target.id) || target} close={closeDialog} />
      )}
      {dialog.kind === "export" && (
        <Modal title={"Export “" + target.title + "”"} close={closeDialog}>
          <div className="choice-list">
            {[
              ["txt", "file", "Text file", "Term ⇥ definition on each line. Works with Quizlet’s import."],
              ["csv", "grid", "Spreadsheet (CSV)", "Opens in Excel, Numbers or Google Sheets."],
              ["json", "download", "Quizmax file (JSON)", "Everything, including images, audio and settings."],
              ["copy", "copy", "Copy to clipboard", "Tab-separated, ready to paste."],
            ].map(([format, icon, label, hint]) => (
              <button
                key={format}
                className="choice"
                onClick={() => {
                  exportSet(target, format, notify);
                  closeDialog();
                }}
              >
                <Icon name={icon} />
                <span>
                  {label}
                  <small>{hint}</small>
                </span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {dialog.kind === "manage" && (
        <Modal title={"Sets in " + target.name} close={closeDialog}>
          <div className="choice-list">
            {sets.map((s) => (
              <label key={s.id} className="choice">
                <input
                  type="checkbox"
                  checked={s.folder === target.name}
                  onChange={(e) =>
                    change("sets", s.id, { ...s, folder: e.target.checked ? target.name : "" })
                  }
                />
                <span>{s.title}</span>
                <small>{s.cards.length} terms</small>
              </label>
            ))}
          </div>
          <Button kind="primary" onClick={closeDialog}>Done</Button>
        </Modal>
      )}
    </>
  );
  return { folderMenu, setMenu, dialogs, open, copySet };
}
