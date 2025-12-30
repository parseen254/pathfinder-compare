# Pathfinder Compare

A real-time pathfinding algorithm comparison tool built with **Next.js**, **MapLibre GL**, and **OpenStreetMap** data. Visualize how Dijkstra's Algorithm and A* Search explore road networks side-by-side.

![Pathfinder Demo](/public/demo.png)

## Features

- **Real Road Network**: Fetches actual road data from Nairobi, Kenya via OpenStreetMap's Overpass API.
- **Side-by-Side Comparison**: Watch Dijkstra and A* explore simultaneously with live visualization.
- **Landmark-Enhanced A\***: Uses precomputed landmark distances (ALT algorithm) for faster heuristics.
- **Bidirectional Search**: Toggle bidirectional variants for both algorithms.
- **Performance Metrics**: Node visits, execution time, and path distance displayed in real-time.
- **Snap-to-Roads**: Start/end points automatically snap to the nearest road intersection—no "cheating" straight lines.

## Getting Started

### Prerequisites
- Node.js 18+ or Bun

### Installation

```bash
# Clone the repository
git clone https://github.com/parseen254/pathfinder-compare.git
cd pathfinder-compare

# Install dependencies
npm install

# Run the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the app.

## How It Works

1. **Graph Loading**: On first load, the app fetches road network data from OpenStreetMap and builds a weighted graph. This is cached in IndexedDB for subsequent visits.
2. **Landmark Precomputation**: 8 landmarks are selected and shortest paths from each are precomputed. This powers the ALT heuristic for A*.
3. **Algorithm Execution**: Both algorithms run as JavaScript generators, yielding after each node visit to enable smooth animations.
4. **Snap-to-Roads**: User-selected points are snapped to the nearest valid road intersection, ensuring paths are 100% on-road.

## Algorithms Implemented

| Algorithm | Description |
|-----------|-------------|
| **Dijkstra** | Classic shortest-path algorithm. Explores uniformly in all directions. |
| **A\*** | Uses a heuristic (Haversine distance) to guide search toward the goal. |
| **Bidirectional Dijkstra** | Searches from both start and end, meeting in the middle. |
| **Bidirectional A\*** | Combines bidirectional search with landmark-based heuristics. |
| **Landmark A\* (ALT)** | Precomputes distances to landmarks for tighter lower bounds. |

## Tech Stack

- **Framework**: [Next.js 16](https://nextjs.org/) (App Router)
- **Mapping**: [MapLibre GL JS](https://maplibre.org/)
- **Data Source**: [OpenStreetMap](https://www.openstreetmap.org/) via Overpass API
- **Styling**: CSS with custom design system
- **Caching**: IndexedDB for graph persistence

## Project Structure

```
src/
├── app/
│   ├── page.tsx          # Main comparison UI
│   └── globals.css       # Global styles
├── components/
│   └── MapPanel.tsx      # Map visualization component
└── lib/
    ├── pathfinding.ts    # All pathfinding algorithms
    ├── overpass.ts       # OSM data fetching
    └── graphCache.ts     # IndexedDB caching
```

## License

MIT © 2024
