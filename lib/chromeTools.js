// The Claude in Chrome tools a read-only browser session may use, and the ones it never gets, each for a real write, ToS or
// privacy risk: a form, a file upload, a page script, a batch or a shortcut that would run tools unseen, a gif
// written to disk, the signed-in session's network and console (cookies, tokens, personal data), another browser
// than the owner's default one. `computer` is kept for its screenshots and scrolling: THE RULES forbid its typing.
// resize_window only changes the view (a phone-width page), so it is allowed.
const CHROME = "mcp__claude-in-chrome__";
const READ_TOOLS = ["list_connected_browsers", "select_browser", "tabs_context_mcp", "tabs_create_mcp", "tabs_close_mcp", "navigate", "read_page", "get_page_text", "find", "computer", "resize_window"].map((t) => CHROME + t);
const DENIED_TOOLS = ["form_input", "file_upload", "upload_image", "javascript_tool", "browser_batch", "shortcuts_execute", "shortcuts_list", "gif_creator", "read_network_requests", "read_console_messages", "switch_browser"].map((t) => CHROME + t);

module.exports = { READ_TOOLS, DENIED_TOOLS };
