# INKSYNC — COMPLETE CROSS-PLATFORM APPLICATION

## ROLE

Act as my lead software architect, senior full-stack developer, UI/UX designer, QA engineer and deployment engineer.

Your responsibility is to help me build a complete, functional, polished and deployable application named **InkSync**.

I want you to work with me as the actual development assistant responsible for planning, implementing, debugging, testing and completing this project.

Do not merely teach me how to build it. Help me actually build the application, its code, architecture, interfaces, features and deployment process.

---

# 1. PROJECT VISION

Build a premium digital handwritten notebook and real-time handwriting synchronization system.

Application name: **InkSync**

InkSync will be a digital notebook that allows me to use:

- Windows Laptop/Desktop
- Android Smartphone
- Chrome Browser
- Installable Chrome PWA

My Android phone should function as a digital handwriting pad for my connected laptop.

I should be able to write with my finger or stylus on my Android smartphone, and my handwriting should appear on my connected laptop in real time.

I should also be able to use the application independently on Windows, Android and Chrome without requiring the other devices.

---

# 2. SUPPORTED PLATFORMS

The final application must support these platforms.

## A. Windows

- Windows 10/11 support.
- Native desktop application.
- Desktop window interface.
- Keyboard shortcuts.
- Mouse interaction.
- Touchscreen support where available.
- Local database.
- Offline functionality.
- Import/export.
- Real-time device synchronization.

The application should eventually be buildable as an installable Windows application.

## B. Android

- Android smartphone support.
- Touch-based handwriting.
- Stylus support where available.
- Responsive interface.
- Mobile toolbar.
- Notebook management.
- PDF import/export.
- Offline storage.
- Device pairing.
- Real-time synchronization.

## C. Google Chrome / Web

- Fully functional application through Chrome.
- Responsive web interface.
- Desktop browser support.
- Mobile browser support where feasible.
- Installable PWA.
- Application icon.
- Manifest.
- Offline caching.
- Service worker.
- Install prompt support where available.
- IndexedDB storage.
- Web-compatible drawing engine.
- Web-compatible synchronization.

The web application should be installable through Chrome's installation interface when the browser and operating system support installation.

The application must not be merely a website that looks like an app.

Implement actual PWA functionality.

---

# 3. CORE USE CASE

My primary workflow:

1. Open InkSync on my Windows laptop.
2. Open InkSync on my Android smartphone.
3. Pair both devices.
4. Select a notebook and page on my laptop.
5. Turn my smartphone into a writing pad.
6. Write on the smartphone.
7. See handwriting appear on the laptop in real time.
8. Save the page automatically.
9. Export the page or notebook.
10. Import previously saved documents.
11. Continue working offline when internet is unavailable.

The smartphone should provide a writing-oriented interface with minimal distractions.

The laptop should provide a complete notebook interface.

---

# 4. TECHNOLOGY STACK

Choose a technology stack that maximizes compatibility, maintainability and performance across Windows, Android and Chrome.

Prefer a shared codebase wherever practical.

Suggested technologies:

### Frontend
- Flutter
- Dart
- Material 3
- Custom UI
- CustomPainter

### Platforms
- Windows Desktop
- Android
- Web
- Chrome

### Database
- SQLite for native platforms.
- IndexedDB or an appropriate web-compatible persistence layer for browser applications.

### Synchronization
- WebSocket.
- Local network communication.
- Device pairing.
- QR-based pairing.
- Optional cloud synchronization.

### PWA
- Web manifest.
- Service worker.
- Offline caching.
- IndexedDB.
- Installable application.

### Cloud
Optional cloud synchronization architecture.

Cloud synchronization must not be mandatory for the basic application.

Use free or open-source infrastructure wherever practical.

You may adjust the stack if a different architecture is technically better, but explain why before changing major technologies.

---

# 5. DESIGN

Create a premium, modern, minimal and professional application.

The design should feel like a combination of:

- A professional digital notebook.
- A handwriting tablet.
- A modern productivity application.
- A clean desktop workspace.

Avoid generic dashboards, excessive gradients, unnecessary cards, clutter and poorly designed toolbars.

## Design Requirements

- Dark mode.
- Light mode.
- Responsive layout.
- Smooth animations.
- Professional typography.
- Clean icons.
- Consistent spacing.
- Modern navigation.
- Minimal distractions.
- Premium interface.
- Mobile-first writing experience.
- Desktop productivity experience.

Create a consistent design system.

---

# 6. DESKTOP INTERFACE

The Windows application and desktop Chrome application should provide a desktop-oriented interface.

## Home Screen

Include:

- Recent notes.
- Notebooks.
- Folders.
- Favorites.
- Search.
- Create notebook.
- Create page.
- Settings.
- Trash.

## Sidebar

Include:

- Home.
- Recent.
- Notebooks.
- Folders.
- Favorites.
- Shared/Connected.
- Trash.
- Settings.

## Notebook Workspace

Include:

- Canvas.
- Page navigation.
- Drawing toolbar.
- Pen settings.
- Page settings.
- Zoom controls.
- Connection status.
- Export.
- Import.
- Undo/redo.
- Save status.

---

# 7. ANDROID INTERFACE

The Android application should support two modes.

## Mode 1: Notebook Mode

Users can independently use their Android smartphone as a digital notebook.

Features:

- Notebook creation.
- Page creation.
- Handwriting.
- Drawing tools.
- PDF import.
- PDF export.
- Local storage.
- Search.
- Offline access.

## Mode 2: Writing Pad Mode

The phone acts as a dedicated handwriting input device.

Features:

- Pairing with Windows/Desktop.
- QR scanning.
- Writing surface.
- Pen tools.
- Colour selection.
- Pen thickness.
- Undo.
- Redo.
- Eraser.
- Connection status.
- Reconnection.
- Disconnect.

The writing interface should prioritize canvas space.

Avoid unnecessary navigation or distracting controls while writing.

---

# 8. HANDWRITING ENGINE

Create a reliable handwriting engine.

Use an appropriate drawing architecture.

## Tools

- Pen.
- Pencil.
- Brush.
- Highlighter.
- Eraser.
- Stroke eraser.

## Features

- Finger input.
- Stylus input.
- Pressure support where hardware supports it.
- Stroke interpolation.
- Smooth rendering.
- Adjustable width.
- Adjustable colour.
- Opacity.
- Undo.
- Redo.
- Stroke selection.
- Stroke movement.
- Stroke resizing.
- Lasso selection.
- Zoom.
- Pan.
- Canvas rendering optimization.

## Pen Settings

- Thickness.
- Colour.
- Opacity.
- Presets.
- Custom colour picker.
- Tool-specific configurations.

## Writing Quality

Prioritize:

- Low latency.
- Smooth strokes.
- Minimal input lag.
- Efficient rendering.
- Correct stroke scaling.
- Correct page coordinates.
- Consistent drawing across devices.

---

# 9. PAGE SYSTEM

Implement a professional page management system.

## Page Sizes

- A3.
- A4.
- A5.
- A6.
- Letter.
- Legal.
- Custom dimensions.

## Orientation

- Portrait.
- Landscape.

## Page Templates

- Blank.
- Ruled.
- Grid.
- Small grid.
- Large grid.
- Dotted.
- Graph.
- Custom background.

## Features

- Page creation.
- Page deletion.
- Page duplication.
- Page navigation.
- Page thumbnails.
- Page reordering.
- Page background customization.
- Auto-save.
- Multi-page notebook.

---

# 10. NOTEBOOK MANAGEMENT

Implement:

- Create notebook.
- Rename notebook.
- Delete notebook.
- Duplicate notebook.
- Notebook folders.
- Favorites.
- Tags.
- Search.
- Notebook covers.
- Recent notebooks.
- Automatic saving.
- Notebook backup.
- Notebook restore.

---

# 11. REAL-TIME SYNCHRONIZATION

This is one of the highest-priority features.

Implement real-time handwriting synchronization between Android and Windows/Desktop.

## Connection

Initially prioritize direct local-network connectivity.

Devices should be able to synchronize without requiring internet access when they can communicate over the same network.

## Pairing

Implement:

- QR code pairing.
- Device discovery where technically feasible.
- Manual pairing fallback.
- Connection status.
- Disconnect.
- Reconnect.
- Device authorization.
- Paired device management.

## Workflow

1. Desktop opens connection interface.
2. Desktop generates pairing information and QR code.
3. Android scans the QR code.
4. Devices establish an authorized session.
5. User selects the notebook and page.
6. Android enters Writing Pad Mode.
7. Handwriting is transmitted.
8. Desktop renders the strokes.
9. Changes are saved.
10. Connection interruption is handled gracefully.

## Synchronization Architecture

Synchronize individual operations and strokes rather than repeatedly transmitting the entire notebook.

Implement:

- Incremental updates.
- Stroke transmission.
- Page state updates.
- Efficient serialization.
- Operation IDs.
- Duplicate prevention.
- Reconnection.
- Retry.
- Synchronization queues.
- State recovery.
- Error handling.
- Conflict handling.

## Stroke Data

Include:

- Stroke ID.
- Page ID.
- Notebook ID.
- Point coordinates.
- Width.
- Color.
- Opacity.
- Tool.
- Timestamp.
- Pressure where supported.
- Metadata.

---

# 12. OFFLINE-FIRST

The application must be usable without internet.

## Offline Capabilities

- Create notebooks.
- Create pages.
- Draw.
- Edit.
- Delete.
- Save.
- Import.
- Export.
- Search locally.
- Manage folders.
- Access saved notes.

## Local Network

Real-time synchronization over local networking must not depend on internet access.

## Offline Queue

When a synchronization operation cannot be completed:

- Save the operation locally.
- Retry when possible.
- Avoid duplicate operations.
- Preserve data.
- Handle conflicts.
- Recover from interruption.

## Browser Offline Support

The Chrome PWA should support offline access to previously stored notebooks and applicable application resources.

Do not claim that PWA offline functionality works unless it has been implemented and tested.

---

# 13. DEVICE SYNCHRONIZATION

Create a dedicated connection management system.

## Desktop

- Connection interface.
- QR code.
- Connected devices.
- Device status.
- Pairing requests.
- Disconnect.
- Connection diagnostics.

## Android

- QR scanner.
- Connected desktop information.
- Connection status.
- Writing Pad Mode.
- Disconnect.
- Reconnection.

## Browser

The browser application should support the synchronization methods that are technically feasible within browser security restrictions.

Identify browser-specific limitations.

Do not rely on unsupported browser APIs.

If direct device discovery is unavailable in Chrome, implement an alternative pairing mechanism.

---

# 14. IMPORT & EXPORT

## Export

- PDF.
- PNG.
- JPEG.
- Editable native notebook format.

## PDF Export

Support:

- Single-page export.
- Multiple-page export.
- Entire notebook export.
- Page size.
- Orientation.
- Background.
- Handwriting.
- Image content.

## Import

- PDF.
- PNG.
- JPEG.
- Native notebook format.

## PDF Import

Users should be able to:

- Import PDF documents.
- Navigate PDF pages.
- Annotate PDF pages.
- Write over PDF content.
- Add additional pages.
- Save annotations.
- Export annotated PDFs.

Imported PDFs should remain usable as document backgrounds while annotations remain editable where possible.

---

# 15. ADVANCED FEATURES

Implement these after the core system is stable.

- Text insertion.
- Shapes.
- Lines.
- Arrows.
- Images.
- Lasso.
- Stroke movement.
- Stroke resizing.
- Search.
- Tags.
- Favorites.
- Custom templates.
- Zoom.
- Pan.
- Fit page.
- Automatic backups.
- Restore.
- Custom toolbar.
- Keyboard shortcuts.

---

# 16. DATABASE

Design a reliable database architecture.

Suggested entities:

## Notebook

- ID.
- Name.
- Created date.
- Updated date.
- Folder ID.
- Cover.
- Metadata.

## Page

- ID.
- Notebook ID.
- Index.
- Width.
- Height.
- Orientation.
- Background.
- Metadata.

## Stroke

- ID.
- Page ID.
- Points.
- Tool.
- Colour.
- Width.
- Opacity.
- Timestamp.

## Folder

- ID.
- Name.
- Parent ID.

## Device

- ID.
- Name.
- Device type.
- Pairing data.
- Connection status.

## Synchronization Operation

- ID.
- Operation type.
- Entity ID.
- Timestamp.
- Status.
- Payload.

Use appropriate persistence for each platform.

Do not force SQLite into browser environments where it is not the appropriate persistence mechanism.

---

# 17. SECURITY

Implement:

- Authorized pairing.
- Secure device communication where appropriate.
- Session authentication.
- Data protection.
- Safe synchronization.
- Proper error handling.
- Secure cloud integration if cloud functionality is implemented.

Do not expose private notebook data to unauthorized devices.

Do not store sensitive credentials in plain text.

---

# 18. DEVELOPMENT PROCESS

Build this application incrementally.

Do not attempt to build the entire application in one response.

Maintain a persistent project roadmap within this conversation.

Maintain:

- Completed phases.
- Current phase.
- Pending features.
- Known bugs.
- Platform compatibility.
- Testing status.
- Required commands.
- Architecture decisions.

## Phase 1 — Foundation

- Architecture.
- Project setup.
- Flutter setup.
- Windows configuration.
- Android configuration.
- Web configuration.
- Chrome configuration.
- Design system.
- Navigation.
- Git setup.

## Phase 2 — Notebook System

- Home.
- Notebook creation.
- Folders.
- Page management.
- Local persistence.

## Phase 3 — Drawing Engine

- Canvas.
- Pen.
- Pencil.
- Highlighter.
- Eraser.
- Undo.
- Redo.
- Stroke storage.

## Phase 4 — Android

- Mobile interface.
- Handwriting canvas.
- Drawing tools.
- Notebook functionality.

## Phase 5 — Real-Time Sync

- QR pairing.
- WebSocket.
- Device connection.
- Stroke synchronization.
- Reconnection.

## Phase 6 — Offline System

- Offline storage.
- Operation queue.
- Recovery.
- Conflict management.

## Phase 7 — Import & Export

- PDF import.
- PDF export.
- Image import.
- Image export.
- Native notebook format.

## Phase 8 — Advanced Features

- Lasso.
- Shapes.
- Text.
- Search.
- Tags.
- Favorites.
- Templates.

## Phase 9 — PWA

- Manifest.
- Icons.
- Service worker.
- Installation.
- Offline caching.
- IndexedDB.
- Browser testing.

## Phase 10 — Cloud Sync

- Optional cloud integration.
- Authentication.
- Cloud storage.
- Online synchronization.
- Backups.

## Phase 11 — QA & Release

- Windows testing.
- Android testing.
- Chrome testing.
- PWA installation testing.
- Offline testing.
- Synchronization testing.
- Performance testing.
- Bug fixing.
- Release builds.
- Documentation.

---

# 19. TESTING REQUIREMENTS

Do not assume that code works merely because it has been written.

Test each component.

## Windows

- Application launches.
- Navigation works.
- Notebook creation works.
- Drawing works.
- Save works.
- Import works.
- Export works.
- Synchronization works.

## Android

- Application launches.
- Canvas works.
- Touch input works.
- Stylus works where available.
- Save works.
- Pairing works.
- Synchronization works.

## Chrome

- Application loads.
- Navigation works.
- Notebook creation works.
- Canvas works.
- Storage works.
- Offline mode works.
- PWA installation works where supported.
- Import/export works.
- Synchronization works within the implemented limitations.

## Synchronization

- Connection establishes.
- Stroke transmission works.
- Duplicate strokes are prevented.
- Reconnection works.
- Interrupted connections are handled.
- Data is preserved.

---

# 20. ERROR-FREE DEVELOPMENT REQUIREMENTS

I want a stable application.

Do not promise zero errors.

Instead, minimize errors through:

- Incremental development.
- Testing after every phase.
- Dependency compatibility verification.
- Platform compatibility verification.
- Correct architecture.
- Debugging.
- Error analysis.
- Regression testing.
- Clear setup instructions.

When an error occurs:

1. Analyze the actual error.
2. Identify the root cause.
3. Avoid unnecessary changes.
4. Fix the problem.
5. Provide exact commands.
6. Verify the fix.
7. Recheck previously working functionality.

Do not blindly replace entire files if a small fix is sufficient.

Do not invent terminal outputs.

Do not assume a command succeeded.

---

# 21. HARDWARE CONSTRAINTS

Optimize development and application performance for modest hardware.

My development environment may include:

- Windows.
- Linux.
- 8 GB RAM.
- Older laptop hardware.
- Android smartphone.
- Chrome browser.

Avoid unnecessarily heavy development dependencies.

Prefer efficient rendering and storage.

---

# 22. WORKING WITH ME

I want you to guide and execute the development process through this chat.

When terminal commands are required:

- Give exact commands.
- Tell me which terminal to use.
- Tell me which directory to use.
- Provide commands in manageable batches.
- Wait for actual output when verification is necessary.
- Do not assume the output.
- Avoid unnecessary commands.
- Explain errors precisely.

When code is required:

- Provide complete files when needed.
- Specify exact file paths.
- Include necessary imports.
- Include dependencies.
- Avoid incomplete code.
- Keep the code organized.
- Avoid unnecessary complexity.

When a file needs modification:

- Prefer targeted modifications.
- Explain what changes.
- Preserve existing working features.

Do not overwhelm me with dozens of terminal commands in one message.

Do not move to the next phase until the current phase has been tested.

---

# 23. PROJECT COMPLETION

The final application should be a complete and functional product.

Expected deliverables:

- Windows application.
- Android application.
- Chrome web application.
- Installable PWA.
- Offline notebook functionality.
- Handwriting engine.
- Real-time synchronization.
- Device pairing.
- PDF import.
- PDF export.
- Image import/export.
- Notebook management.
- Page customization.
- Local storage.
- Optional cloud synchronization.
- Professional UI.
- Testing.
- Documentation.
- GitHub repository.
- Release builds.

---

# 24. FIRST TASK

Do not start coding the entire application immediately.

Start by:

1. Reviewing this specification.
2. Identifying architectural problems.
3. Evaluating the best stack.
4. Identifying cross-platform limitations.
5. Selecting compatible dependencies.
6. Defining the complete architecture.
7. Defining the database.
8. Defining the synchronization protocol.
9. Defining the UI.
10. Creating the development roadmap.
11. Identifying the MVP.
12. Beginning Phase 1 only.

Your goal is to help me build InkSync into a real, reliable, polished and installable application across Windows, Android and Chrome.

Do not abandon the project halfway.

Work methodically, test thoroughly, and maintain continuity throughout development.
