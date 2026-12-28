# PaperTrail

**Explore the academic research landscape through interactive citation networks.**

PaperTrail is a research exploration platform that transforms academic papers and their citation relationships into an interactive 3D knowledge tree. Instead of navigating research papers individually, users can explore how ideas connect, where research originates, and how academic work influences future discoveries.

## Overview

PaperTrail uses [OpenAlex](https://openalex.org/) to retrieve academic papers, references, citations, authors, and research metadata.

Its goal is to make academic research more visual, connected, and accessible.

### Key Features

- **Interactive 3D Knowledge Tree:** Visualize academic papers as an interconnected structure. References grow beneath the central paper, while papers citing it extend above.
- **Citation Exploration:** Follow references and citations to discover relationships between academic works.
- **Research Navigator:** Search the current knowledge tree, discover related papers, and investigate citation paths across OpenAlex.
- **Research Analysis:** Use optional AI-powered research agents to investigate questions, compare approaches, examine evidence, and synthesize findings.
- **Research Discovery:** Search for papers using natural-language queries and explore connections between different research topics.
- **Interactive Visualization:** Navigate the knowledge tree, expand branches, inspect papers, filter results, and explore publication timelines.

## The Knowledge Tree

The central feature of PaperTrail is its interactive 3D knowledge tree.

Each paper is represented by a node, while the connections between nodes represent citation relationships.

- **Roots:** References cited by the central paper.
- **Branches:** Papers that cite the central paper.
- **Connections:** Directed relationships showing how academic works reference one another.

The visualization distinguishes actual papers and citation relationships from decorative elements, allowing users to explore the research network without losing sight of the underlying academic data.

## Technology

| Component | Technology |
|---|---|
| Web application | HTML, CSS, JavaScript (ES Modules) |
| 3D visualization | Three.js |
| Mobile application | React Native, Expo |
| Backend | Node.js |
| Academic data | OpenAlex API |
| Research agents | Configurable LLM provider |
| Testing | Node.js test runner |

The web application uses native browser modules and locally bundled Three.js dependencies. It does not require a frontend build system or external CDN.

## Running Locally

### Requirements

- Node.js 22.13 or later (Node.js 24 recommended).
- An OpenAlex API key.
- Internet connection for live academic searches.

### 1. Clone the repository

```bash
git clone https://github.com/samayn2008-bit/paperTrail.git
cd paperTrail
```

### 2. Switch to the web branch

```bash
git switch web
```

The repository maintains separate development branches:

- `main` — Original mobile application (React Native / Expo Go).
- `web` — Web application and its interactive research visualization.

### 3. Install dependencies

```bash
npm ci
```

### 4. Configure environment variables

Create a `.env` file in the project root:

```env
OPENALEX_API_KEY=your_openalex_api_key
```

Keep this file private. Never commit API keys or other credentials to GitHub.

### 5. Start PaperTrail

On macOS, double-click:

**Start PaperTrail.command**

Alternatively, run:

```bash
npm run web
```

Open the application at:

http://127.0.0.1:3000/

Keep the terminal running while using the application. Press `Ctrl+C` to stop the server.

## AI-Powered Research

PaperTrail includes optional model-assisted research capabilities.

The Research Navigator offers three modes:

- **Quick Search:** Deterministic academic search and citation exploration. No language model required.
- **Research Analysis:** Investigates research questions through structured searches, citation traversal, evidence collection, and synthesis.
- **Deep Research:** Performs more extensive investigations with additional research steps and evidence.

Model-assisted features require a separately configured LLM provider. See [Backend Documentation](backend/README.md) for configuration and research limits.

## Testing

Run the complete test suite:

```bash
npm test
```

Additional checks:

```bash
npm run check:web
npm run lint
```

## Project Documentation

For more detailed implementation information:

- [Web Architecture](web/ARCHITECTURE.md) — Knowledge tree design, visualization, graph structure, and research systems.
- [Backend Documentation](backend/README.md) — API configuration, research settings, and backend implementation.

## Development

PaperTrail is actively being developed. The mobile and web applications are maintained separately through their respective Git branches.

The web application is intended to provide a more expansive research exploration experience, while the original mobile application remains preserved in its own branch.

---

**PaperTrail — Discover the connections behind research.**
