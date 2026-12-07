###############################################################
#
#   sudokuSolver.py
#
#   desc: uses a wave function collapse algorithm to replace all
#       zeros in a list of 81 numbers with a number 1-9 following
#       the constraints of the game sudoku
#
#   pre: takes a list of 81 numbers as input
#
#   post: returns a list of 81 numbers between 1 and 9 as a solved
#       sudoku puzzle
#
#   Author: Jacob Haapoja
#   Copyright 2023
#
###############################################################

import numpy as np

def sudokuSolver(input: list):
    puzzle = [[[range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)]], 
              [[range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)]], 
              [[range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)]], 
              [[range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)]], 
              [[range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)]], 
              [[range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)]], 
              [[range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)]], 
              [[range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)]], 
              [[range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)], [range(1, 10)]]]

    for i in range(9):
        for j in range(9):
            if (input[(i*9)+j] != 0)
        
def propagate(puz: list, coords: list):
    if (len(puz[coords[0]][coords[1]]) == 1)
        val = puz[coords[0]][coords[1]][0]
        for i in range(9)
            puz[i][coords[1]].remove(val)
            puz[coords[0]][i].remove(val)

        x = coords[0] % 3
        y = coords[1] % 3

        if (x == 0 and y == 0)
            puz[coords[0]+1][]

def main():

    return True

if __name__ == '__main__':
    main()