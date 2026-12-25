"""
Build the opening network JSON from the raw ECO data.

Reads ecoA.json through ecoE.json plus opening_themes.json (hand-curated
themes and extra move orders) and writes opening_network.json, a graph of
positions connected by moves, transpositions and shared themes.

The real work lives in game_analyzer/opening_network.py. This script is
just a shortcut that matches build_openings.py.

Usage:
    cd backend/eco
    python build_opening_network.py
"""

import os
import sys

# Make backend/ importable so we can reach game_analyzer
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))

from game_analyzer.opening_network import main  # noqa: E402

if __name__ == '__main__':
    main()
