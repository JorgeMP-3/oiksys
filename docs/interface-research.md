# How good work applications are made, and what serves OikSys

Research done on 2026-12-25, before the interface is designed again. It says how applications that people use all day solve six things, why, and which part serves OikSys. **Nothing here is built or decided.**

How to read it:

- **What others do** is evidence. Each claim links to its source: a line of code, a page or a measurement ([how it was measured](#15-how-it-was-measured)).
- **For OikSys** is the opinion of whoever wrote this, drawn from that evidence. So are the two sketches and the sections 9 to 13.
- Orca is read at [version 1.4.322](https://github.com/stablyai/orca/tree/c5ec58c36a9a914e56abd73b93273a5717efbe80), of 2026-12-24. Its links lead to that version, so the lines do not move.

| Section | Section |
|---|---|
| [1. What weighs most](#1-what-weighs-most) | [9. All together: a sketch](#9-all-together-a-sketch) |
| [2. What was studied, and OikSys today](#2-what-was-studied-and-oiksys-today) | [10. Where an application differs from the approved look](#10-where-an-application-differs-from-the-approved-look) |
| [3. The frame and the navigation](#3-the-frame-and-the-navigation) | [11. For the technical base](#11-for-the-technical-base) |
| [4. Actions and their buttons](#4-actions-and-their-buttons) | [12. Where the sources disagree](#12-where-the-sources-disagree) |
| [5. From the computer to the phone](#5-from-the-computer-to-the-phone) | [13. What is least certain](#13-what-is-least-certain) |
| [6. The keyboard](#6-the-keyboard) | [14. Pictures: what is here and what is linked](#14-pictures-what-is-here-and-what-is-linked) |
| [7. Loading, empty and error states](#7-loading-empty-and-error-states) | [15. How it was measured](#15-how-it-was-measured) |
| [8. What makes it look cared for](#8-what-makes-it-look-cared-for) | |

## 1. What weighs most

In order of how much they would change OikSys.

1. **One frame for every page.** Title, main button, views, filters and list always in the same place. In Orca it is one component that five of its six pages use. In OikSys, over 14 pages, the title appears at six heights, with two margins and on two backgrounds.
2. **The first screen is the work that waits for you, and it is solved there.** On a phone screen 844 px high, OikSys starts it at 1,028 px, below the edge. Its rows only offer a link to another application. *Solved* is not one thing: taking a notice off your list is yours alone, and finishing a piece of work is for everybody ([section 4](#4-actions-and-their-buttons)).
3. **A short menu, right without touching it.** What comes by default has to be good, because it cannot be counted on that people will arrange it: in GitLab, 2.1% of the active users pinned an entry in the last 30 days. That figure counts who changed something in that time, not how many people use the original menu. How many entries is a hypothesis to try, not a finding. A person in Paid Media sees 20 entries in OikSys; three of them answer with an error.
4. **On the phone, another arrangement and not the same page in one column.** Four or five destinations always visible at the bottom, details that rise from below and rows made to be touched.
5. **Fewer sizes and weights of text.** It is the measurable part of «it looks cheap». On the computer, the first screen of OikSys uses 10 sizes and 7 weights; the same measure gives 2 to 5 sizes and 3 to 5 weights in GitHub, GitLab and Zulip.
6. **`⌘K` does things, and not only finds them.** The search box is already there and is well made. It lacks the actions.
7. **Nothing moves by itself, and no text promises what is not known.** Space is kept for what has not arrived. An error says what happened, whether it depends on the person, and the next step.

## 2. What was studied, and OikSys today

### The applications

| Application | Why it is here | How it was seen |
|---|---|---|
| [Orca](https://github.com/stablyai/orca) | The owner's example. Computer and phone, with its design rules written down | Its code and its rules, read. Its own component examples, run and photographed |
| [Linear](https://linear.app/now/behind-the-latest-design-refresh) | Dense, used all day, and it explains why and how it redesigned itself | What it publishes, and its documentation |
| [Shopify admin](https://shopify.dev/docs/apps/design) | The nearest in structure: **a frame that holds applications made by others**, for any kind of company | Its public rules for those applications |
| [GitHub](https://primer.style/product/) | Its design system, Primer, is public and gives reasons | Its rules, and a public page measured |
| [GitLab](https://about.gitlab.com/blog/navigation-research-blog-post/) | A menu that had grown too much, with published research and figures | Its articles, a public issue, and a public page measured |
| [Slack](https://slack.com/blog/productivity/a-redesigned-slack-built-for-focus) | It went from one long list to a few places | Its announcement and its help |
| [Zulip](https://zulip.com/help/keyboard-shortcuts) | Very dense, with everything on the keyboard | Its help, and its public chat measured |
| [Superhuman](https://blog.superhuman.com/how-to-build-a-remarkable-command-palette/) | The clearest text about the command box | That article |

General rules come from Apple's [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/), [WCAG 2.2](https://www.w3.org/TR/WCAG22/) (the accessibility standard), and the studies of Nielsen Norman Group (NN/g).

No account was opened anywhere. **Linear, Slack, Shopify and Superhuman are known through what their makers say, not through use.**

### OikSys today, measured

The example company at commit `605966f`, theme `oiksys`, signed in as the invented person of Paid Media, at 1440 × 900 and 390 × 844. What changes with the other theme, `company`, is said in each line.

| What | Result |
|---|---|
| The look it opens with | **Not the approved one.** `deploy/example/site.json` sets `"theme": "company"`: green, round corners and another typeface. The approved look only appears on choosing the theme `oiksys` |
| Position of the title in the 14 pages of the menu that belong to the new frame | Six heights (81, 85, 89, 93, 117 and 125 px), two left margins (269 and 281 px) and two backgrounds (white and grey). In `company`, also six: 81, 85, 89, 93, 121 and 129 |
| A filled button on the first screen of those pages | None in 10 of the 14. One in two of them, two in «Galería» and four in «Aplicaciones» |
| Menu | 20 entries. `/anuncios/`, `/tableros/` and `/crm/` answer 503, and Plane leads to an invented address |
| Where «Te toca hoy» (*what you have to do today*) starts in Inicio, the home page | 652 of 900 px on the computer; 1,028 of 844 px on the phone, after scrolling. In `company`, 639 and 989 |
| What goes before it | The date, a card with one link, five figures and «Accesos rápidos», which repeats the menu |
| Text in capitals in the whole of Inicio | About 30 pieces: 28 in this measure, 30 in the one of the review. In `company`, none |
| Rows of «Bandeja» (the tray) that fit whole | 4 on the computer; 2 on the phone, 160 and 176 px high |

### The same first screen in others

| Page | Sizes of text, computer and phone | Weights, computer and phone | Whole rows, computer | Whole rows, phone | Targets under 44 px, phone |
|---|---|---|---|---|---|
| OikSys, Inicio | 10 and 9 | 7 and 5 | – | – | 0 of 10 |
| OikSys, Bandeja | 9 and 7 | 6 and 4 | 4 | 2 | 1 of 12 |
| OikSys, Clientes | 8 and 5 | 6 and 3 | 5 (all there are) | 4 | 0 of 8 |
| [GitHub, issues](https://github.com/stablyai/orca/issues) | 5 and 4 | 3 and 3 | 5 | 0 | 29 of 33 |
| [GitLab, work items](https://gitlab.com/gitlab-org/gitlab/-/work_items) | 3 and 3 | 5 and 2 | 7 | 2 | 46 of 53 |
| [Zulip, recent conversations](https://chat.zulip.org/#recent) | 2 and 3 | 3 and 2 | 19 | 18 | 70 of 70 |

With the theme `company`, OikSys has the same sizes on the computer and one weight less. Three readings:

- OikSys has the most kinds of text and among the fewest rows. The distance is larger on the computer than on the phone.
- **OikSys has the smallest share of small targets of the four.** Its controls grow to 44 px on touch screens (`public/_frame/v1/tokens.css`, last block), and whatever is designed next has to keep it. It is a measure of boxes: nobody tried them with a finger, and the counts of the others include some hidden links ([how it was measured](#15-how-it-was-measured)).
- **Whoever opens the example does not see the look that was approved.** Before judging a design, the example has to open with it.

## 3. The frame and the navigation

*Frame*: what stays while the page changes. *Rail*: the narrow bar of a side. *Band*: a horizontal strip of fixed height.

### What others do

**The frame withdraws.** Linear calls its bar and header an [«inverted L»](https://linear.app/now/how-we-redesigned-the-linear-ui) that governs the content. In 2026 it made the bar dimmer, with the rule [«Don't compete for attention you haven't earned»](https://linear.app/now/behind-the-latest-design-refresh): once you have arrived, the menu is no longer what matters. Orca says the same of itself: it hosts other tools, so [its own interface «should recede and frame»](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/STYLEGUIDE.md#L5).

**Every page has the same frame inside.** In Orca it is [one component](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/components/rail-page/RailPage.tsx#L6-L10) that five pages share: a band of 52 px for the title and the actions, another of 42 px for views and filters where a page needs it, and the content. The sixth, the one that pairs a phone, [has its own bar](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/components/mobile/MobilePageContent.tsx#L104-L122). One variable holds the side margin, 24 px or 16 when narrow, and everything lines up with it. *Why:* the hand learns one place. Linear redesigned its headers in 2026 because actions like sharing or copying a link [«no longer appeared in predictable places»](https://linear.app/now/behind-the-latest-design-refresh).

![Orca's page frame, wide on the left and narrow on the right. The title, a count and one filled button on top; views on the left and filters and search on the right below; then the rows](images/interface-research/orca-page-frame.png)

*Orca's frame, wide and narrow, with the invented data of its own examples. When narrow, the buttons keep their place and lose their text. © 2026 Lovecast Inc., [MIT](images/interface-research/orca-LICENSE.txt).*

**Few destinations.**

| Application | What is always visible |
|---|---|
| Orca, computer | [Up to six pages](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/components/app-rail/app-rail-destinations.ts#L65-L82) and the list of workspaces. [A new profile starts with three](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/shared/settings/default-global-settings.ts#L167-L181). What does not fit goes to «More»: [«the rail never scrolls»](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/components/app-rail/app-rail-overflow.ts#L17-L20) |
| Slack | [Four](https://slack.com/help/articles/16764236868755-An-overview-of-Slacks-new-design): Home, direct messages, Activity and Files. Activity is «a single view of everything that might need your attention» |
| GitLab | Five pinned, then the rest in eight folded groups ([public page](https://gitlab.com/gitlab-org/gitlab/-/work_items)) |
| Shopify | From the seventh entry of an application on, [they fold into «View more»](https://shopify.dev/docs/apps/design/navigation#app-nav) |

**The default has to be good by itself.** GitLab published [its figures in September 2026](https://gitlab.com/gitlab-org/gitlab/-/work_items/629143): 2.1% of its active users pinned an entry in the last 30 days. Somebody who pinned one before is not in that figure and may still use it, so it does not say how many people keep the original menu. The issue has other percentages with other bases, which it does not explain, so they are left out. Apart from that, it made a trial with its own staff: when the bar showed only the pinned ones, one in five arranged it, and most of those kept about five.

The same issue says what went wrong in those ten days. It is the list of precautions for anyone who shortens a menu:

- the daily entry of somebody was missing;
- nobody explained the change;
- there was no way back to the whole menu;
- without group titles, long lists were hard to read;
- settings were no longer where people looked for them.

**An application inside another does not bring its own frame.** Shopify asks its applications [not to recreate its side bar, its top bar or its search](https://shopify.dev/docs/apps/design/app-structure#app-body). The application gives its [entries](https://shopify.dev/docs/api/app-home/latest/app-bridge-web-components/app-nav), its [title and its actions](https://shopify.dev/docs/api/app-home/latest/app-bridge-web-components/title-bar), and the frame draws them. It also asks [not to repeat the menu inside the page](https://shopify.dev/docs/apps/design/navigation#app-nav), and its example of the mistake is a card called «Quick access».

**Hidden menus are used less.** In a [study of NN/g with 179 people](https://www.nngroup.com/articles/hamburger-menus/), on the computer the hidden menu was used in 27% of the cases and the visible one in 48%. On the phone, 57% against 86% when part of it was visible. It is from 2016 and about websites, not work applications.

**Coming back leaves things as they were.** In Orca, pressing the entry of the page you are on [does not reset it](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/components/app-rail/app-rail-destinations.ts#L92-L96), and the list hidden by a page [returns when you leave it](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/components/app-rail/app-rail-layout.ts#L54-L72).

### For OikSys

| Serves | Does not serve |
|---|---|
| **One page frame with two bands, the second only where there are views or filters**, for the pages of the portal, the modules and the tools. It is the change that corrects most things at once | Orca's rail of icons without text. Its public is technical and spends the day in it; a person who opens OikSys three times a day has to read «Clientes» |
| **A few entries chosen by role, and «Todo»** with the whole list, by groups. Slack shows four, GitLab five pinned, Orca three in a new profile, and Shopify folds from the seventh. None of them proves a number: **six is the hypothesis**, and what holds it is which daily pages OikSys has, not what others do | Making people arrange their own menu as the solution. It can exist; it cannot be what makes the menu good |
| **An entry that is not installed is not shown.** One that is down is shown and says so | Several levels of menu that fold. With a few entries they are not needed |
| **Inicio is the list of what waits for you.** «Accesos rápidos» goes, because it is the menu again, and so does the card of a single link | A home page made of figures. A figure that asks for something is a row of the list; one that does not belongs to Resultados |
| **Help, news, guides and «how it connects» under one entry**, Ayuda | |

When the menu is shortened, GitLab's five precautions become five checks.

**OikSys already has a place for the default.** With [`oiksys-views.v1`](contracts/oiksys-views-v1.md) a person can order their menu and share it. What applies is, in this order: the view the person chose, the one Administration gives to their role, the one of the installation, and the built-in one, which shows everything. Good defaults are the second and the third, which today start empty, and the fourth. Nothing new is needed for people to arrange their menu, and a view never grants access.

Two things to decide in the plan: whether Inicio and Bandeja are one page (today both show the same figures and notices), and which entries each role gets. The second is a matter of the installation, because the roles of a workshop are not those of an agency.

## 4. Actions and their buttons

### What others do

**One main action per page, always in the same corner.** Orca: [«The page's single filled action»](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/components/rail-page/RailPageHeader.tsx#L185-L217), at the right of the title. The secondary ones have an outline and the rest go under «⋯». Shopify: [«Give each page one primary action: the task that merchants most often come to the page to do»](https://shopify.dev/docs/apps/design/navigation#primary-and-secondary-actions). Apple: [only one, on the trailing side](https://developer.apple.com/design/human-interface-guidelines/toolbars). *Why:* if two buttons are filled, neither says where to begin.

**Creating is possible from anywhere.** Slack added a [«create» button](https://slack.com/blog/productivity/a-redesigned-slack-built-for-focus) for messages, channels and more. Linear put [«Create Issue» at the top of every screen](https://linear.app/changelog/2025-10-16-mobile-app-redesign) of its phone application.

**The label says what will happen.** Verb and object, such as «Create template» ([Shopify](https://shopify.dev/docs/apps/design/navigation#primary-and-secondary-actions)). To confirm, the name of the action and never «Yes» or «OK» ([Primer](https://primer.style/product/scenario-patterns/delete)).

**The row is solved in the row.** In Linear's tray you [delete, postpone or mark as read](https://linear.app/docs/inbox) without opening. Shopify puts the actions of a row [in its last cell, never filled](https://shopify.dev/docs/apps/design/layout#using-tables). GitLab opens the item [in a panel beside the list](https://docs.gitlab.com/tutorials/left_sidebar/); if there is no room, the panel covers it.

**What only appears under the pointer does not exist on a phone.** Orca only hides controls [where there is a pointer](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/assets/main.css#L29-L30).

**Undo before asking.** [Primer](https://primer.style/product/scenario-patterns/delete): a question interrupts everybody and people accept it out of habit; undoing helps the one who made a mistake. The friction grows with the damage: none if it can be undone, a question for one thing, typing its name for what affects everybody. Orca [clears a list at once and offers to undo it](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/components/activity/thread-list/activity-clear-completed.ts#L62-L90).

**Saving, one way per form.** [Primer](https://primer.style/product/ui-patterns/saving) never mixes saving by itself and saving with a button in one form, and does not disable the button when something is missing: it says what is missing on pressing it. [Orca does the same](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/styleguide/components.md). In Shopify, changing a field brings up [one bar with Save and Discard](https://shopify.dev/docs/api/app-home/latest/app-bridge-web-components/save-bar), always the same.

**Going back is quiet.** Cancel and Close [carry no colour](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/styleguide/ux-rules.md#L31). Red is for what is lost.

### For OikSys

The place of each kind of action, the same on every page:

| Action | Place | Look |
|---|---|---|
| The main one of the page | Right end of the title band | Filled blue. One, or none |
| One or two frequent ones | At its left | Outline |
| The rest of the page | «⋯» at the end of that group | Menu with text |
| On one row | End of the row, under the pointer or with the focus. On touch, one always visible and the rest on opening the row | Outline or icon with a name |
| On several rows | A bar that replaces the views band while there is a selection | Number selected, actions, Cancel |
| On the open item | Under its title in the panel | One filled, the rest outlined |
| Destructive | Last in its menu, apart | Red text. Filled red only in the confirmation |
| Anything | `⌘K` | Row with its shortcut |

- **Each row of Bandeja needs its own verb, and not the same one.** Bandeja only reads today: «Abrir en Plane», «Llevar a proyecto en Plane ↗», «Decidir en Recepción», and a notice of an agent without a link has no action at all. It joins three kinds of thing, and one button for all would say something false about two of them:

  | Kind of row | Example | Verb | What it does | Who can |
  |---|---|---|---|---|
  | **Notice**, only mine | Somebody mentioned you, an agent finished | «Visto» (*seen*) | It leaves my list. Nobody else sees a change | Whoever received it |
  | **Decision** asked of somebody | A piece to review, a conversation without a client | Its own: «Revisar», «Clasificar» | The decision, for everybody | Whoever was asked, if they still have the permission |
  | **Work** that several share | A task with a date | «Hecho» (*done*) | It ends for the whole team | Whoever can edit it where it lives |

  «Más tarde» (*later*) is personal and serves the three: it hides the row for me until a day.

  **Without Plane.** A workshop has no tasks from Plane, so it has no «Hecho» until there is a place of its own to keep work. Its notices from agents and what comes in through Reception, if it has them, work the same: «Visto» and «Clasificar» do not depend on Plane.

  **If it cannot be saved**, the row stays, with the reason beside it: «No se ha guardado», and «Reintentar» only if trying again can help; «Luis lo ha cambiado antes», with the row as it is now; and, if the answer never came, that it is not known, without sending it again. If the person may not do it, the verb is not there and «Abrir» is. Nothing disappears before the server has said yes.

  Which of these the server can do today is for the plan.
- **The filters with «Aplicar» apply when chosen**, and stay in the address, so that a filtered page can be shared ([Primer](https://primer.style/product/scenario-patterns/filter)).
- **The blue is spent on the main action.** An underlined blue link in each row makes everything look equally important.

*Does not serve:* dragging as the only way of doing something, and menus on the right button as the only place of an action. Both are invisible to whoever does not know them, and neither works well with a finger.

## 5. From the computer to the phone

### What others do

**The phone is for another moment.** Linear's is «purpose-designed for [“away from keyboard” workflows](https://linear.app/changelog/2024-09-19-introducing-linear-mobile)»: to know, to write something down and to unblock others. Orca's starts with [what needs you and what is working](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/mobile/src/home/tabs/MobileHomeFeedTab.tsx#L38). Its repository has [a picture of it](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/assets/feature-wall/mobile-companion-app-showcase.jpg).

What changes, piece by piece:

| On the computer | On the phone | Source |
|---|---|---|
| Side bar | Bar at the bottom with icon **and** text: «Feed», three destinations and «More», which adds up the notices of what it holds | [Orca](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/mobile/src/home/tabs/MobileHomeTabBar.tsx#L40-L79) |
| – | It stays visible on changing section, and is for going, not for doing | [Apple](https://developer.apple.com/design/human-interface-guidelines/tab-bars) |
| Menu that unfolds | Sheet that rises from below, with what destroys apart | [Orca](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/mobile/src/components/sheets/ActionSheetModal.tsx#L16-L52) |
| Compact row, for the pointer | Row of 48 points, or 60 with a second line | [Orca](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/mobile/src/components/list/ListRow.tsx#L103) |
| Table | List: the main datum and a line with the rest | Orca's rows, the same link |
| Header with several buttons | [At most two](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/mobile/src/components/nav-bar/NavBar.tsx#L88); the rest under «⋯» | Orca |
| Search on top | Search at the bottom, with the filters beside it, [«under the thumb»](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/mobile/src/components/nav-bar/BottomSearchBar.tsx#L88) | Orca |
| Side bar with pages and filters | The pages become a previous screen; the filters, a menu or a sheet | [Primer](https://primer.style/product/ui-patterns/navigation) |

**It depends on the space, not on the device.** Orca's frame changes with the width of the page and [not with that of the window](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/components/rail-page/RailPage.tsx#L6-L10) (a [container query](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Containment/Container_queries)), so a panel beside it does not break it. Its phone application only uses the wide arrangement [from 700 px wide and 600 on the short side](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/mobile/src/layout/responsive-layout-metrics.ts#L29-L32), so a phone turned sideways stays a phone.

**Sizes for the finger.** Apple gives [44 × 44 points, with a minimum of 28](https://developer.apple.com/design/human-interface-guidelines/accessibility). The standard asks for [24 × 24 px](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), and [44 × 44](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html) at its highest level.

**A sheet is for something brief.** NN/g asks for [a visible close button, that Back closes it, and never one sheet over another](https://www.nngroup.com/articles/bottom-sheet/).

### For OikSys

- **Bar at the bottom with Inicio, Bandeja, Clientes, one by role, and Más.** The menu button at the top goes. «Más» opens the same list as «Todo».
- **The main button stays at the right of the title, with its text**, as on the computer. Orca floats it at the bottom right. One place for both sizes is learnt once, and NN/g warns that [reaching the bottom more easily is not true for everybody](https://www.nngroup.com/articles/bottom-sheet/), because phones are held in several ways. It has to be tried on the owner's iPhone.
- **Each table says which two or three data are its phone row.** Clientes already turns into cards, of between 93 and 169 px. With two lines they would be 60 to 66, and about twice as many would fit: it is an estimate.
- **What waits for you, first**, in the first screen, without a greeting or a date in large letters.

Four details of a website on an iPhone, which a native application does not have:

| Detail | What to do |
|---|---|
| Safari enlarges the page on touching a field with text [under 16 px](https://css-tricks.com/16px-or-larger-text-prevents-ios-form-zoom/) | Fields of 16 px on touch screens |
| The bottom bar can fall under the line of the iPhone | [`viewport-fit=cover` and `env(safe-area-inset-bottom)`](https://webkit.org/blog/7929/designing-websites-for-iphone-x/). `src/render-frame.mjs` does not ask for it today |
| The height of the screen changes when Safari hides its bars | [`dvh`](https://web.dev/blog/viewport-units) instead of `vh` |
| With the keyboard open, the bottom bar takes room from what is being written | Hide it meanwhile, [as Orca does](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/mobile/src/home/tabs/MobileHomeTabBar.tsx#L139-L145) |

*Does not serve:* a second application for the phone, which is what Orca has. It costs two interfaces. Nor sliding a row sideways as the only way of doing something.

## 6. The keyboard

### What others do

**One box for everything.** In Orca, `⌘K` is [«Search everything»](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/shared/keybindings/definitions-core-1.ts#L36-L42). Superhuman gives [the rules](https://blog.superhuman.com/how-to-build-a-remarkable-command-palette/): the same key everywhere, only one box, every action inside, tolerant of how each person names things, and with the shortcut shown beside the action, so that it is learnt by using it. On closing, the focus returns to where it was. Linear puts first the actions [of what you are looking at](https://linear.app/changelog/2019-12-18-new-command-menu).

![Orca's command box: a field, a list with the recent things already there, one row chosen, and a last line with the keys that work](images/interface-research/orca-palette.png)

*Before anything is typed it already offers the recent things, and the last line says which keys work. © 2026 Lovecast Inc., [MIT](images/interface-research/orca-LICENSE.txt).*

**A list of actions, only one.** Orca has [108 with a name, words to find them and their keys](https://github.com/stablyai/orca/tree/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/shared/keybindings) in one place. Some have [no key on purpose](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/shared/keybindings/definitions-core-1.ts#L107-L125), so as not to take one from another program. The key shown on screen [has to be the real one](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/STYLEGUIDE.md#L66-L75).

**Groups are entered with Tab and walked with the arrows.** It is the convention for [bars of buttons](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/) and in general [between and inside components](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/).

**`?` shows the keys** in [GitHub](https://docs.github.com/en/get-started/accessibility/keyboard-shortcuts) and [Zulip](https://zulip.com/help/keyboard-shortcuts).

**Keys that type something must be possible to turn off.** They are triggered by accident, above all by whoever dictates. It is a [requirement of the standard](https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html), and it is not only about letters: it covers `/`, `?` even with Shift, and sequences such as `G` `I`. There are three ways of meeting it: turning them off, changing them for one with `Ctrl`, `⌘` or `Alt`, or that they only work while the focus is in the list they act on. [GitHub has the setting](https://docs.github.com/en/get-started/accessibility/keyboard-shortcuts).

### For OikSys

The box of `public/_frame/v1/search.js` already opens with `⌘K`, `Ctrl K` and `/`, gives the focus back, ignores accents and finds pages before asking the server. **It lacks three things: recent things before typing, the actions, and the keys of each one.**

| Keys | For | Seen in |
|---|---|---|
| `⌘K` / `Ctrl K` | Search or do | Orca, Linear, Superhuman. OikSys already |
| `/` | Search | GitHub, GitLab. OikSys already |
| `?` | List of keys | GitHub, Zulip |
| `↑` `↓`, also `J` `K` | Move along the list | Linear, Zulip |
| `Enter` | Open | All |
| `Esc` | Close the panel, the sheet or the box | All |
| `C` | Create | Zulip |
| `G` and then `I` | Go to Inicio, and one letter for each entry | Linear: [`G` then `I`](https://linear.app/docs/inbox) for its tray |
| `H` | Later | [Linear](https://linear.app/docs/inbox) |

- Seven or eight are enough. The rest is in the box.
- They have to be read by the character and not by the position of the key: on a Spanish keyboard `/` and `?` need Shift.
- The letters come from English. With Spanish labels, `C` works for «Crear» and `H` for «Hecho», which is not what it does in Linear. It is decided when the labels are.

- **One switch in the profile turns off all those that type something:** `/`, `?`, `C`, `H`, `J`, `K` and the `G` ones. `⌘K`, the arrows, `Enter` and `Esc` stay. `/` is already there today without a switch, so it is a debt, not only a rule for what is new. `J`, `K` and `H` only act with the focus in the list.
- **Writing always wins.** Inside a field, or while a letter with an accent is being composed, none of them acts.
- **The focus never gets lost.** On closing a panel, a sheet or the box it [returns to what opened it](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/). If that row is no longer there, because it was solved, it goes to the next one, and if there is none, to the title of the list.
- **What changes is said without moving the focus.** «Visto. Quedan 4» goes in a [status message](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) that a screen reader reads by itself.

*Does not serve:* the hundred shortcuts of Orca, or changing them one by one. They answer to people who write code all day.

## 7. Loading, empty and error states

### What others do

**The answer depends on how long it takes.**

| Time | [Orca](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/styleguide/ux-rules.md#L5-L19) | [Primer](https://primer.style/product/ui-patterns/loading) |
|---|---|---|
| Up to 0.1 s | Nothing | Nothing |
| 0.1 to 1 s | The button stops answering | Nothing: a flash makes it seem slower |
| 1 to 3 s | Plus an indicator or another text | Indicator without a percentage |
| Over 3 s | The stage it is in | With progress, if it is known |
| Over 10 s | – | In the background, so that the person can go on |

The classic limits are [0.1, 1 and 10 seconds](https://www.nngroup.com/articles/response-times-3-important-limits/): it seems immediate, the thread is not lost, attention goes.

**What has not arrived already has its place.** Titles and buttons are drawn at once; only what is missing is grey. Orca reserves the space of what can change size, and on the phone each block [keeps its last height](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/mobile/src/home/tabs/MobileHomeFeedTab.tsx#L76-L90) and never shows the grey twice. Google measures these jumps with CLS (*Cumulative Layout Shift*), and [0.1 or less is good](https://web.dev/articles/cls).

![An Orca page while it loads, on the left, and loaded, on the right. The titles, the order and the comment box are the same; the text that is missing is drawn as grey lines](images/interface-research/orca-loading.png)

*While loading and loaded. The order does not change and the box for writing already works. Even so the comments rise about 20 px: it is reduced, not perfect. © 2026 Lovecast Inc., [MIT](images/interface-research/orca-LICENSE.txt).*

**The change is seen first and corrected if it fails.** Orca [paints it, and takes it back with a message](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/components/pull-request-page/edit/issue-updates.ts#L54-L76) if the server says no.

**There are four kinds of empty state, with different texts.**

| Why it is empty | What it says | Source |
|---|---|---|
| Nothing has been created yet | What the page is for, and the button to begin | [Primer](https://primer.style/product/ui-patterns/empty-states) |
| Everything is done | That there is nothing pending, without a button | Primer, «temporarily empty» |
| The filter leaves nothing | Which filter, and a button to clear it | [Primer](https://primer.style/product/scenario-patterns/filter), [Orca](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/components/task-page/task-page-empty-state.ts#L33-L40) |
| It could not be read | That it could not, never that there is nothing: [people would think they have lost their data](https://primer.style/product/ui-patterns/degraded-experiences) | Primer |

**If one part fails, the rest works.** Primer separates [what is essential to a page from what enriches it](https://primer.style/product/ui-patterns/degraded-experiences). If the second fails, the page is shown without it. A count that cannot be read is hidden. The menu never disappears.

**The error, where it happened and with a way out.** [Shopify](https://shopify.dev/docs/apps/design/user-experience/alerts): under the field, as close as possible, always with a path, without technical words and not in a window, unless it happened inside that window. Orca keeps on screen [what has to be read, retried or copied](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/STYLEGUIDE.md#L77-L88), and asks that [no text claims what has not been verified](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/STYLEGUIDE.md#L77-L88).

### For OikSys

- **Nothing visible before one second**, except in the button that was pressed, which stops answering at once. Then grey lines with the shape of the content.
- **One component of state for the whole product**, with these kinds: nothing yet, all done, filter without results, could not be read, without permission, not installed. The last two do not say «try again».
- **The CRM page promises «Suele volver en unos minutos» (*it usually comes back in a few minutes*) when it was never installed.** It is the exact case of a text that claims more than it knows. See the [plan for service availability messages](https://github.com/JorgeMP-3/oiksys/blob/cd154b9c/docs/plan.md#compare-the-screens).
- «An unknown figure is `null`, never zero», the rule of this repository, is what Primer asks with its counts. The screen has to respect it too: a dash, or nothing.
- **Undo, in a line at the bottom that does not leave by itself in a few seconds.** Successes that can already be seen need no message.

*Does not serve:* drawings in empty states. [Primer](https://primer.style/product/ui-patterns/empty-states) uses them to welcome newcomers and [Shopify](https://shopify.dev/docs/apps/design/visual-design) recommends illustrations; the owner does not want them, and Orca shows that an icon and a line are enough.

## 8. What makes it look cared for

> **Since 30 December 2026 the [design guide](../.agents/skills/oiksys-design/SKILL.md) decides how a screen looks.** The owner approved it that day. Where the proposal of this section says something else (text of 14 px, titles of 18, a white sheet with lines between rows of 40), follow the guide. What others do stays as evidence.

### What others do

**Few sizes, each with its job.**

| | Title of the page | Text | Secondary | Smallest |
|---|---|---|---|---|
| [Orca, computer](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/STYLEGUIDE.md#L50-L57) | 15 | 14, and 13 in dense rows | 12 | 11 and 10 |
| [Orca, phone](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/mobile/src/theme/mobile-theme.ts#L325-L361) | 17 to 25 | 16 | 14 | 11 |
| [Primer](https://primer.style/product/primitives/typography) (GitHub) | 16, 20 or 32, to choose | 14 | 12 | 12 |
| [Apple, iPhone](https://developer.apple.com/design/human-interface-guidelines/typography) | – | 17 | – | 11 |
| OikSys today | 28 | 14 | 13 and 12 | 11 |

In Orca the title of a page is 1.1 times the text. Primer offers three sizes of title without saying here which page takes which, so it proves nothing about it. In OikSys it is twice, and also at weight 820 and in an expanded width. Linear keeps [the expressive typeface for headings](https://linear.app/now/how-we-redesigned-the-linear-ui) and a plain one for the rest.

**Colour means something, or it is not there.** Orca: [«color is reserved for state»](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/STYLEGUIDE.md#L5), and even its notice dot is [«a muted blue so a standing hint never shouts»](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/assets/main.css#L435). Shopify gives [one meaning to each colour](https://shopify.dev/docs/apps/design/visual-design), never uses it to tell categories apart, and allows [one signal of severity per row](https://shopify.dev/docs/apps/design/layout#using-tables). The labels of the GitLab page that was measured show the opposite: a single row has eleven labels in ten colours, and none stands out.

**Structure should be [«felt not seen»](https://linear.app/now/behind-the-latest-design-refresh).** Linear [removed separators and softened the others](https://linear.app/now/behind-the-latest-design-refresh), and made its icons fewer and smaller. Orca allows [three heights and no fourth](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/STYLEGUIDE.md#L62): a line, a line with a slight shadow, and floating. Its rubric forbids [a card inside another](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/styleguide/ux-review-rubric.md#L13-L33).

**Everything aligned.** Text to the left and [numbers to the right](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/styleguide/ux-review-rubric.md#L13-L33). Linear spent time aligning labels, icons and buttons in its bar: [you do not see it, you feel it after a few minutes](https://linear.app/now/how-we-redesigned-the-linear-ui).

**One density per page.** Shopify works on [a grid of 4 px](https://shopify.dev/docs/apps/design/layout#spacing) and asks [not to change density in the middle of a page](https://shopify.dev/docs/apps/design/layout#information-density).

**Movement explains, it does not decorate.** Orca uses it to [soften what opens and to avoid jumps](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/styleguide/ux-review-rubric.md#L13-L33). On the phone it starts fast and settles without a bounce: [a sheet takes 480 ms to come and 300 to go](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/mobile/src/components/motion/sheet-motion-values.ts#L4-L26). It stops for whoever has asked for less movement.

### For OikSys

What «cheap» is, seen in the pages: on Inicio, the date, «Tus aplicaciones», «Avisos», «Accesos rápidos», «Te toca hoy» and «Notificaciones» are six headings of almost the same strength. None wins, and each brings a grey phrase explaining it. Around them, capitals in a monospaced typeface (theme `oiksys`), coloured boxes and underlined links ask for attention at the same time.

| Rule | Proposal |
|---|---|
| Sizes, computer | **18** title, **14** text and rows, **13** controls and second line, **12** the smallest. **24** only for figures that are the content |
| Sizes, phone | **22** title, **16** text and fields, **14** second line, **13** group titles, **11** only under the icons of the bar |
| Weights | **400**, **500** and **650**. The 820 widened stays for the website, the sign-in page and the logo |
| Capitals and JetBrains Mono | Out of labels and headings. Figures use Archivo with figures of equal width (`tabular-nums`). JetBrains Mono, only for codes and identifiers |
| Blue | The main action, where you are, and what is new. Not each link of each row |
| Red, amber, green | Only state, always with a word. Never as the background of a box with a figure |
| Boxes | The content is one white sheet with lines between rows. No box inside another |
| Rows | One line, 40 px; two lines, 56. On touch, 48 and 60 at least |
| Explanatory phrases under a title | None. If the title does not explain itself, change the title |
| Movement | 120 to 200 ms, starting fast. Nothing moves on entering a page |

*Does not serve:* Orca's 10 to 13 px for so much of its text, made for people who look at code; its grey as the only colour, because blue is the identity of OikSys; nor its round corners. **Square corners stay.** Linear recalls that Apple's language for professional programs, ProKit, was that of [«flatter gradients and sharper edges»](https://linear.app/now/linear-liquid-glass).

## 9. All together: a sketch

It is a way of seeing the rules at once, not the design. The data are those of the example company.

![Sketch of the computer version: menu on the left, page with a title band, a views band, a list and a panel](images/interface-research/sketch-computer.png)

| | What it is | Rule |
|---|---|---|
| 1 | OikSys at the top left and the company under it. Decided by the owner on 2026-12-25. The form of the logo is provisional: the owner chooses between two | – |
| 2 | The entries of this role, and «Todo» with the rest. Their number is a hypothesis | [3](#3-the-frame-and-the-navigation) |
| 3 | Title and real number, always at this height | [3](#3-the-frame-and-the-navigation) |
| 4 | The only filled button of the page | [4](#4-actions-and-their-buttons) |
| 5 | Views on the left, filter on the right | [3](#3-the-frame-and-the-navigation) |
| 6 | The row is solved without opening it, each kind with its verb: «Hecho» for a task, «Visto» for a notice, «Clasificar» for a decision | [4](#4-actions-and-their-buttons) |
| 7 | The open item, beside the list | [4](#4-actions-and-their-buttons) |
| 8 | Search, and also do | [6](#6-the-keyboard) |

In this sketch there are two filled buttons, «Nuevo» and «Hecho» of the panel. The rule is one per region (page and open item), and it is worth checking with real content whether it is confusing.

![The home page on a phone. On the left, today. On the right, the sketch: what is late and what is for today, each row with the button of its kind, a button to create and a bar with five destinations](images/interface-research/today-and-sketch-phone.png)

Today with the theme `oiksys`, on the left, and the sketch: **1** what waits for you, first; **2** the main button, where it is on the computer; **3** solved without leaving, with a different word for what ends for everybody («Hecho») and what only leaves your list («Visto»); **4** five destinations always visible; **5** texts that do not compete.

## 10. Where an application differs from the approved look

The approved look (blue `#0047ff`, Archivo, JetBrains Mono, square corners, light and dark) is that of a public website, which is read once. An application is looked at all day.

**Two things are not open.** The portal uses the theme `oiksys`, confirmed again by the owner on 2026-12-25, and OikSys goes at the top left with the company under it, decided the same day. **The rest of this table is a proposal and needs the owner's yes**, seen on a real page.

> No such yes is on record. What the owner approved, on 30 December 2026, is the [design guide](../.agents/skills/oiksys-design/SKILL.md): the heavy headings stay for the name of the page and what leads it, and the blue is large, once in each screen.

| Approved | Proposed for the application | Why |
|---|---|---|
| Heavy, wide Archivo headings | 18 px, weight 650, almost normal width | The title says where you are; it does not have to convince ([8](#8-what-makes-it-look-cared-for)) |
| JetBrains Mono for figures and labels | Only codes | Figures in columns are read just as well with `tabular-nums`, and there is one typeface less |
| Blue as the great colour | Blue in small amounts | If it is everywhere, it does not point at anything |
| Square corners | The same, 2 px, and 4 on the sheet | It is a trait of its own |
| Light first, then dark | The same, nothing to approve. In dark, `#19e3f0` marks and does not fill, as `tokens.css` already says | – |
| Two themes, `oiksys` and `company`, and the first one by default | Only the first. Each company gives its name, its logo in the sign-in page and, if anything, one accent colour | See below |

**About the company's colours.** Linear went from [98 variables per theme to three](https://linear.app/now/how-we-redesigned-the-linear-ui): base, accent and contrast, which is also chosen. The rest is calculated in a colour space (LCH) where two colours of equal lightness look equally light. For OikSys it would mean fewer values to choose, not that they are right by themselves: the contrast checks of `tests/frame-tokens.test.mjs`, in light and dark, would have to cover the colour each company gives. Shopify asks its applications to express their brand [«with a light touch»](https://shopify.dev/docs/apps/design/visual-design).

## 11. For the technical base

It is studied apart. This is what was found on the way, for whoever decides it.

1. **The page frame has to be a declaration, not a template to copy.** Each page says its title, number, main action, other actions, views, filters and state; only one piece of code draws it. If pages from the server and tools in React live together, both have to give the same markup to the same stylesheet. It is what prevents six heights of title.
2. **Tools and pages take their look from two sets of names.** `devkit/ui/tokens-shell.css` is a copy of `public/_shell/v1/shell.css`, with names `--ox-…`. The pages of the frame use `--ok-…`. *Tokens* are the named values of colour, size and space that everything takes. When this was studied the two sets also had different colours and type, and tools looked like another product. Since then `tests/frame-tokens.test.mjs` fails if their values differ. While there are two sets, a change has to be made twice.
3. **A tool gives data to the frame and does not draw it.** Shopify solves it with three pieces that the application declares and the frame paints: [entries](https://shopify.dev/docs/api/app-home/latest/app-bridge-web-components/app-nav), [title and actions](https://shopify.dev/docs/api/app-home/latest/app-bridge-web-components/title-bar), and [the bar for saving](https://shopify.dev/docs/api/app-home/latest/app-bridge-web-components/save-bar). It would be an addition to `oiksys-frame.v1`.
4. **One list of actions** with identifier, name, words, key, permission, whether it is available and what it does. From it come the button, the menu, `⌘K` and the help. In Orca an action of the box [has nearly all of that](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/components/cmd-j/quick-actions.ts#L37-L49); the key and the permission are additions of this document. The permission goes in the list so that nobody is offered what they cannot do; the server checks it all the same.
5. **Pages from the server do not have to blink.** With [`@view-transition`](https://developer.mozilla.org/en-US/docs/Web/CSS/@view-transition) the browser joins two pages of the same address without JavaScript. [Safari has it since 18.2](https://webkit.org/blog/16301/webkit-features-in-safari-18-2/). The previous shell uses it (`public/_shell/v1/shell.css`, line 594) and **the new frame has lost it**. So the feeling of an application does not, by itself, force a change to React.
6. **Orca's stack is not the reason why it is good.** React, Tailwind and Radix are inside, but its order comes from [written rules](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/STYLEGUIDE.md), one frame and few components.
7. **Each state can be seen by itself.** Orca has [examples of each component](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/agents-md-refs/component-fixtures.md) (loading, empty, with error, narrow) that are photographed with one command. The pictures of this document come from there. It is a cheap way of not forgetting states.
8. **The phone, from the same pages.** Orca keeps [a second interface](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/ARCHITECTURE.md#L59-L63) in React Native. OikSys can do it with container queries over one markup.
9. **Everything at once, behind a switch.** Linear argues that changing [one view at a time makes the whole more disjointed](https://linear.app/now/a-design-reset), and worked behind a switch that let it compare. OikSys lives that today with two generations. The frame, the tokens and the header should reach all pages together, although the content of each one improves later.

## 12. Where the sources disagree

| Question | One side | The other | Proposal |
|---|---|---|---|
| When a wait is shown | Orca, [after 0.2 s](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/src/renderer/src/components/ui/DelayedLoadingStatus.tsx#L5-L21) in some places | Primer and [NN/g](https://www.nngroup.com/articles/skeleton-screens/), after 1 s | 1 s: the usual read of a website ends before |
| Short messages that leave by themselves (*toasts*) | Orca and Shopify use them | [Primer advises against them](https://primer.style/accessibility/patterns/accessible-notifications-and-messages): they leave before some people read them, and are far from what was done | Only to undo, and they stay until closed or until the next action. Never for an error |
| Main button on the phone | Orca, floating at the bottom | GitHub and Linear, on top | On top. Try it on an iPhone |
| Detecting a touch screen | Orca and OikSys enlarge controls with `pointer: coarse` | Primer calls it [unreliable](https://primer.style/product/getting-started/foundations/responsive), because many devices have both | Keep it for size, where a mistake only costs space. Never to hide a function |
| More than five tabs at the bottom | Linear, because [its users often need more](https://linear.app/now/linear-liquid-glass) | [Apple](https://developer.apple.com/design/human-interface-guidelines/tab-bars), five or fewer when they can be changed | Five |
| Text in capitals | Orca keeps it for [the smallest group labels, 11 px](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/STYLEGUIDE.md#L56) | On the pages that were measured, GitLab has none and Zulip two | None. If they are missed, only in the group titles of the menu |
| Whether people arrange their menu | Linear and Orca offer it | In GitLab, 2.1% pinned something in 30 days | Good defaults first |

## 13. What is least certain

1. **Nobody who works with OikSys has been watched.** Everything about what they need comes from its pages and from other products. An hour beside two people, one of them outside an agency, would be worth more than several of these sections.
2. **How many entries, which ones and which main action correspond to each role.** They are the decisions with most weight, and here there is only the method.
3. **Marking as done, postponing and assigning inside OikSys** needs a place to keep it when there is no Plane. It has not been looked at whether the server can today.
4. **Linear, Slack, Shopify and Superhuman, only from their own texts**, which tell the good part.
5. **The number of sizes and weights is a symptom.** The four applications that were compared are not a sample, and they were seen without an account, on one page each.
6. **The sizes of section 8 have not been tried** with real content, nor in dark, nor by someone with tired eyes. Zulip lets each person [choose between 12 and 20](https://zulip.com/help/font-size), and it may be worth it.
7. **The study about hidden menus is ten years old** and about websites.

## 14. Pictures: what is here and what is linked

This repository is being prepared to be public, so:

| Picture | Where | Why |
|---|---|---|
| Orca, three | Here, with [its licence](images/interface-research/orca-LICENSE.txt) | Its code is MIT and the data are the invented ones of its examples. Pictures with logos of other companies were left out. The line icons are those of Lucide ([its licence](https://lucide.dev/license)) |
| Orca, whole application | Linked: [computer](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/assets/readme-hero.jpg), [phone](https://github.com/stablyai/orca/blob/c5ec58c36a9a914e56abd73b93273a5717efbe80/docs/assets/feature-wall/mobile-companion-app-showcase.jpg) | They show brands of third parties |
| Linear, Slack, Shopify, Apple, Superhuman | Linked | They belong to their owners |
| GitHub, GitLab, Zulip | Linked. They were photographed only to measure and are not kept here | They show names and faces of real people |
| OikSys, today and sketches | Here | Only invented data |

## 15. How it was measured

On 2026-12-25, with Chromium through Playwright 1.62.1, in a disposable container. Each page once, signed out except in OikSys, in light mode, at 1440 × 900 and at 390 × 844 with a touch screen. GitHub, GitLab and Zulip change every day: the figures are of that moment.

- **Sizes and weights:** the different values of `font-size`, rounded to a tenth, and of `font-weight` in the text visible on the first screen. Text only for screen readers does not count.
- **Whole rows:** rows of the main list completely inside the first screen, without scrolling.
- **Targets under 44 px:** links, buttons and fields visible on the first screen with a side under 44 px. Links inside a sentence count, although the standard excuses them, and equally for all. So do a few links that are only for screen readers in GitHub and GitLab, and in Zulip each row and the links inside it: the counts of the three are high because of it.
- **Position of the title:** upper and left edge of the `h1`.
- **Background of the title:** the first ancestor with a colour.

<details>
<summary>The core of the script</summary>

```js
// Run in the page. `row` is the selector of a row of the main list; W and H, the size of the screen.
const visible = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e);
  return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && +s.opacity > 0.05
    && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W; };
const forReaders = (e) => { for (let x = e; x && x !== document.body; x = x.parentElement) {
  const r = x.getBoundingClientRect(), s = getComputedStyle(x);
  if ((r.width <= 2 || r.height <= 2) && s.overflow !== "visible") return true;
  if (s.clipPath === "inset(50%)" || s.clip === "rect(0px, 0px, 0px, 0px)") return true; } return false; };
const sizes = new Set(), weights = new Set();
const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
while (texts.nextNode()) {
  const node = texts.currentNode, e = node.parentElement;
  if (!node.textContent.trim() || !e || !visible(e) || forReaders(e)) continue;
  const range = document.createRange(); range.selectNodeContents(node);
  const r = range.getBoundingClientRect();
  if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) continue;
  const s = getComputedStyle(e);
  sizes.add(Math.round(parseFloat(s.fontSize) * 10) / 10); weights.add(s.fontWeight);
}
const targets = [...document.querySelectorAll(
  "a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=link],[tabindex='0']")]
  .filter(visible).map((e) => e.getBoundingClientRect());
const small = targets.filter((r) => r.width < 44 || r.height < 44).length;
const whole = [...document.querySelectorAll(row)].map((e) => e.getBoundingClientRect())
  .filter((r) => r.height > 0 && r.top >= 0 && r.bottom <= H).length;
```

Rows: `li.ok-item` and `.ok-main tbody tr` in OikSys, `li[class*=listItem]` in GitHub, `[data-testid=issuable-container]` in GitLab and `#recent-view-content-tbody tr` in Zulip.

</details>

The pictures of Orca come from its own examples, at the cited version: `rail-page/RailPage` (`full` and `narrow`), `pull-request-page/conversation/conversation-loading` (`coldWide` and `loadedWide`) and `worktree-jump/WorktreeJumpPalette` (`typical`), with `pnpm fixtures:shot`.
