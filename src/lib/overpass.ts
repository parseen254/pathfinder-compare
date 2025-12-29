// Overpass API service for fetching real road network data from OpenStreetMap

// Multiple Overpass API endpoints for fallback
const OVERPASS_ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

export interface OSMNode {
    id: number;
    lat: number;
    lon: number;
}

export interface OSMWay {
    id: number;
    nodes: number[];
    tags: {
        highway?: string;
        name?: string;
        [key: string]: string | undefined;
    };
}

export interface OSMData {
    nodes: Map<number, OSMNode>;
    ways: OSMWay[];
}

// Road types to include - only major roads for faster queries
const HIGHWAY_TYPES = [
    'motorway',
    'trunk',
    'primary',
    'secondary',
    'tertiary',
];

// Fetch road network data from Overpass API with retry logic
export async function fetchRoadNetwork(
    minLat: number,
    minLng: number,
    maxLat: number,
    maxLng: number
): Promise<OSMData> {
    // Query for major roads AND residential for better coverage
    const query = `
[out:json][timeout:45];
way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified)$"](${minLat},${minLng},${maxLat},${maxLng});
out body;
>;
out skel qt;
`;

    // Try each endpoint until one succeeds
    let lastError: Error | null = null;

    for (const endpoint of OVERPASS_ENDPOINTS) {
        try {
            console.log(`Trying Overpass endpoint: ${endpoint}`);

            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 25000); // 25s timeout

            const response = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: `data=${encodeURIComponent(query)}`,
                signal: controller.signal,
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const data = await response.json();

            // Parse the response
            const nodes = new Map<number, OSMNode>();
            const ways: OSMWay[] = [];

            for (const element of data.elements) {
                if (element.type === 'node') {
                    nodes.set(element.id, {
                        id: element.id,
                        lat: element.lat,
                        lon: element.lon,
                    });
                } else if (element.type === 'way') {
                    ways.push({
                        id: element.id,
                        nodes: element.nodes,
                        tags: element.tags || {},
                    });
                }
            }

            console.log(`Fetched ${nodes.size} nodes and ${ways.length} ways from OSM`);
            return { nodes, ways };

        } catch (error) {
            console.warn(`Overpass endpoint ${endpoint} failed:`, error);
            lastError = error instanceof Error ? error : new Error(String(error));
            // Continue to next endpoint
        }
    }

    // All endpoints failed
    throw new Error(`All Overpass API endpoints failed. Last error: ${lastError?.message}`);
}

// Kenya/Nairobi bounds for data fetching - smaller area for faster queries
export const NAIROBI_BOUNDS = {
    minLat: -1.32,
    maxLat: -1.22,
    minLng: 36.76,
    maxLng: 36.90,
};
