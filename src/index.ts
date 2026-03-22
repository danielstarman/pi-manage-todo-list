/**
 * pi-todo-list — A pi extension that replicates GitHub Copilot's manage_todo_list.
 *
 * Provides:
 * - A single `manage_todo_list` tool with read/write operations
 * - A read-only widget showing todo progress
 * - /todos command to toggle widget
 * - /todos clear command to clear the list
 * - Session persistence via tool result details
 */

import type { ExtensionAPI, ExtensionContext } from "@mariozechner/pi-coding-agent";
import { TodoStateManager } from "./state-manager.js";
import { createManageTodoListTool } from "./tool.js";
import { updateWidget, clearWidget } from "./ui/todo-widget.js";

export default function (pi: ExtensionAPI) {
  const state = new TodoStateManager();

  /** Callback invoked after every write — updates the widget */
  let currentCtx: ExtensionContext | undefined;

  const onTodoUpdate = () => {
    if (currentCtx) {
      updateWidget(state, currentCtx);
    }
  };

  // --- Reconstruct state from session on load/switch/fork/tree ---

  const reconstructState = (ctx: ExtensionContext) => {
    currentCtx = ctx;
    state.loadFromSession(ctx);
    updateWidget(state, ctx);
  };

  pi.on("session_start", async (_event, ctx) => reconstructState(ctx));
  pi.on("session_switch", async (_event, ctx) => reconstructState(ctx));
  pi.on("session_fork", async (_event, ctx) => reconstructState(ctx));
  pi.on("session_tree", async (_event, ctx) => reconstructState(ctx));

  // Keep ctx reference fresh on every turn
  pi.on("turn_start", async (_event, ctx) => {
    currentCtx = ctx;
  });

  // Update widget after each turn (in case tool was called)
  pi.on("turn_end", async (_event, ctx) => {
    currentCtx = ctx;
    updateWidget(state, ctx);
  });

  // --- Register the manage_todo_list tool ---

  const tool = createManageTodoListTool(state, onTodoUpdate);
  pi.registerTool(tool);

  // --- Register commands ---

  pi.registerCommand("todos", {
    description: "Toggle todo list widget, show stats, or clear (/todos clear)",
    handler: async (args, ctx) => {
      currentCtx = ctx;

      if (args?.trim().toLowerCase() === "clear") {
        state.clear();
        clearWidget(ctx);
        ctx.ui.notify("Todo list cleared.", "info");
        return;
      }

      const todos = state.read();
      if (todos.length === 0) {
        ctx.ui.notify("No todos. The LLM will create them when working on complex tasks.", "info");
        return;
      }

      const nowVisible = state.toggleWidget();
      if (nowVisible) {
        updateWidget(state, ctx);
        const stats = state.getStats();
        ctx.ui.notify(`Todos visible — ${stats.completed}/${stats.total} completed.`, "info");
      } else {
        clearWidget(ctx);
        ctx.ui.notify("Todo widget hidden. /todos to show again.", "info");
      }
    },
  });
}
