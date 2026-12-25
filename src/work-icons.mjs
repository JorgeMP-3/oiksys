// The line icons of the frame and of the screens people work in: the shapes inside a 24 × 24 box, drawn with a stroke.
import { ICONS } from "./icons.mjs";

export default {
  ...ICONS,
  all: '<path d="M4 7h16M4 12h16M4 17h16"/>', help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.9-1.2 1.9M12 16.6v.1"/>',
  company: '<path d="M5 20V4.5h9V20M14 9.5h5V20M3 20h18"/><path d="M8 8.2h3M8 11.7h3M8 15.2h3"/>', up: '<path d="m6 14.5 6-6 6 6"/>',
  task: '<path d="M9 6.2H5.5V20h13V6.2H15"/><path d="M9 4h6v4H9z"/><path d="M9 12.4h6M9 15.9h4"/>',
  piece: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="m3.5 16 4.6-4.4 3.6 3.4 3.2-3 5.6 5"/><circle cx="15.6" cy="8.8" r="1.3"/>',
  chat: '<path d="M4 5.5h16v10.5h-8.5L7 19.5V16H4z"/><path d="M8 9.3h8M8 12.3h5"/>',
  signal: '<path d="M12 4.5 20.5 19h-17z"/><path d="M12 10v4M12 16.4v.1"/>',
  notice: '<path d="M6.5 16V11a5.5 5.5 0 0 1 11 0v5l1.5 2H5z"/><path d="M10.2 20.2h3.6"/>',
  agent: '<path d="M12 3.8 13.9 9l5.3 1.9-5.3 1.9L12 18l-1.9-5.2-5.3-1.9L10.1 9z"/><path d="M18.5 16.5v4M16.5 18.5h4"/>',
  later: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.2V12l3.2 2"/>',
  back: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>', forward: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>', down: '<path d="m6 9.5 6 6 6-6"/>',
  edit: '<path d="m5 19 .8-3.6L16.4 4.8l2.8 2.8L8.6 18.2z"/><path d="m14.4 6.8 2.8 2.8"/>', trash: '<path d="M5 7h14M9.5 7V4.5h5V7M6.8 7l.8 12.5h8.8L17.2 7"/><path d="M10.3 10.5v5.5M13.7 10.5v5.5"/>',
  dots: '<g fill="currentColor" stroke="none"><circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/></g>', close: '<path d="m6 6 12 12M18 6 6 18"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>', profile: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  tools: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><path d="M16.75 13.5V20M13.5 16.75H20"/>',
  sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>', moon: '<path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z"/>', tool: '<path d="M14.5 6.5a4 4 0 0 1 5-1.2l-2.6 2.6 1.2 2 2.4.2a4 4 0 0 1-5.4 3.5L8 20.5 4 16.5l7-7a4 4 0 0 1 3.5-3z"/>',
};
