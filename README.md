PatternAI

Learn the pattern. Understand the method. Create something original.

PatternAI is an AI-powered writing workspace designed to learn reusable writing patterns from example documents and apply those patterns to entirely new topics.

Instead of simply copying the style or content of an existing document, PatternAI analyses how the examples are structured, how ideas are developed, the writing tone, depth, reasoning and methodology.

It then uses the extracted patterns to help users create original documents while maintaining their preferred approach to writing.

📌 Deployment Status

Temporarily Suspended

PatternAI is currently suspended and is not available as a live application.

The suspension is temporary and does not mean the project has been abandoned. Its source code and technical documentation remain available for review.

Redeployment is planned when sufficient hosting resources are available.

The project remains part of the ongoing development portfolio.

✨ Core Features

📚 Document Analysis

- Upload example documents for analysis.
- Support for PDF, DOCX, TXT and Markdown documents.
- Extract reusable writing structures and patterns.
- Analyse tone, depth, reasoning and methodology.

🧠 Pattern Profiles

- Generate structured Pattern Profiles from example documents.
- Review and edit extracted patterns.
- Save profiles for reuse.
- Maintain reusable writing preferences across different projects.

✍️ AI-Powered Generation

- Generate original documents on new topics.
- Apply saved Pattern Profiles to new writing tasks.
- Preserve preferred structure, tone and depth.
- Keep source examples separate from newly generated content.

📊 Output Evaluation

- Evaluate generated content against learned patterns.
- Assess topic compliance, originality and completeness.
- Provide quality scores.
- Regenerate content when originality requirements are not met.

📝 Editing and Refinement

- Edit generated documents.
- Refine individual sections.
- Apply section-level content actions.
- Copy and export generated work as plain text.

🔐 Authentication and Workspace

- Clerk-powered authentication.
- Authenticated user workspaces.
- User-specific learning sessions.
- Secure document handling and private file storage.

🎯 How It Works

PatternAI follows a structured workflow:

1. Upload: Provide example documents that represent your preferred writing approach.
2. Analyse: AI examines the documents to identify reusable patterns.
3. Extract: A structured Pattern Profile is created from the analysis.
4. Review: Edit and refine the extracted profile.
5. Generate: Provide a new topic and use the saved profile to generate original content.
6. Evaluate: Assess the output for pattern consistency, topic compliance, originality and completeness.
7. Refine: Edit the result or improve individual sections.

The objective is to learn the method behind the writing rather than reproduce the original content.

🛠️ Technology Stack

Frontend

- React
- TypeScript
- Vite
- Wouter
- TanStack Query
- Tailwind CSS
- Radix UI

Backend

- Node.js
- Express.js
- TypeScript
- esbuild

Authentication

- Clerk

Database and ORM

- PostgreSQL
- MongoDB support
- Drizzle ORM

AI

- OpenAI API
- Application-level AI provider abstraction

Document Processing

- PDF text extraction
- DOCX document parsing
- TXT and Markdown processing

Validation and API

- OpenAPI
- Orval
- Zod

Storage

- Private object storage

🏗️ Architecture

PatternAI uses a full-stack architecture consisting of a React frontend and an Express API.

The application separates document analysis, pattern extraction, content generation and output evaluation into distinct stages.

Key architectural decisions include:

- Separating source examples from reusable Pattern Profiles.
- Keeping uploaded document bytes in private object storage.
- Storing document metadata and processing information in the database.
- Using Clerk for authentication and session management.
- Keeping AI provider integrations behind an application-level abstraction.
- Using generated API clients and schema validation for frontend/backend communication.

This structure allows the AI provider and supported infrastructure to evolve without tightly coupling every application feature to a single service.

🔒 Privacy and Security

- Authenticated access to application workspaces.
- Private document storage.
- Server-side handling of AI API credentials.
- Session-based API authentication.
- Separation of source documents and generated content.
- No intentional exposure of private AI credentials to the browser.

Users should avoid uploading sensitive documents unless they understand and accept the application's data-handling and third-party service arrangements.

🚀 Getting Started

Requirements

- Node.js 24
- pnpm 10
- MongoDB or PostgreSQL, depending on the selected database provider.
- Clerk account and application keys.
- OpenAI API key.
- Compatible private object storage configuration.

Installation

Clone the repository:

git clone https://github.com/beyin365-oss/Research.git
cd Research

Install dependencies:

pnpm install --frozen-lockfile

Configure the required environment variables.

For MongoDB deployments:

DATABASE_PROVIDER=mongodb
MONGODB_URI=your_mongodb_connection_string
MONGODB_DB_NAME=patternai

CLERK_SECRET_KEY=your_clerk_secret_key
CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
VITE_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key

OPENAI_API_KEY=your_openai_api_key

DEFAULT_OBJECT_STORAGE_BUCKET_ID=your_bucket_id
PRIVATE_OBJECT_DIR=your_private_directory
PUBLIC_OBJECT_SEARCH_PATHS=your_public_search_paths

For PostgreSQL deployments, configure:

DATABASE_PROVIDER=postgres
DATABASE_URL=your_postgresql_connection_string

Additional storage configuration may be required depending on the hosting provider.

Build

pnpm run build

Start

pnpm start

For additional deployment information, see "DEPLOYMENT.md" (DEPLOYMENT.md).

📂 Project Documentation

- "DEPLOYMENT.md" — Deployment instructions and environment configuration.
- "replit.md" — Project overview, architecture and development guidance.
- "lib/" — Shared libraries, API contracts and database-related packages.
- "artifacts/" — Main application and API implementation.
- "scripts/" — Development and automation scripts.

🗺️ Future Development

Areas for continued development include:

- Improving pattern extraction accuracy.
- More advanced document analysis.
- Better generation consistency.
- Expanded document export formats.
- Improved evaluation and originality assessment.
- Additional AI provider support.
- Performance and scalability improvements.

🎯 Project Goal

PatternAI explores a different approach to AI-assisted writing: learning how someone approaches writing rather than simply asking AI to imitate an existing document.

The long-term goal is to help people preserve their preferred writing methods while producing original work across different subjects and contexts.

© Copyright and License

Copyright © 2026 beyin365-oss. All rights reserved.

PatternAI is proprietary software. Its source code is publicly available for review and evaluation purposes only.

Unauthorized copying, modification, redistribution, sublicensing or commercial use of this project or any part of its source code is prohibited without prior written permission from the copyright holder.

Suggestions and feedback are welcome, but do not grant permission to use or redistribute the source code.
