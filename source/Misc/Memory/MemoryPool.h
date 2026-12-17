/*
 * VUEngine Core
 *
 * © Jorge Eremiev <jorgech3@gmail.com> and Christian Radke <c.radke@posteo.de>
 *
 * For the full copyright and license information, please view the LICENSE file
 * that was distributed with this source code.
 */

#ifndef MEMORY_POOL_H_
#define MEMORY_POOL_H_

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// INCLUDES
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#include <Object.h>

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' MACROS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

// MemoryPool's defines
// Blocks hold objects, which have word-sized attributes, so every pool must start word aligned
#define __BLOCK_DEFINITION(BlockSize, Elements)															\
	uint8 pool ## BlockSize ## B[BlockSize * Elements] __attribute__((aligned(4))); 					\

#define __SET_MEMORY_POOL_ARRAY(BlockSize)																\
	this->poolLocation[pool] = &this->pool ## BlockSize ## B[0];										\
	this->poolSizes[pool][ePoolSize] = sizeof(this->pool ## BlockSize ## B);							\
	this->poolSizes[pool][eBlockSize] = BlockSize;														\
	this->poolFreeHead[pool] = 0;																		\
	this->poolOverflows[pool] = 0;																		\
	pool++;																								\

/// Marks the end of a pool's list of free blocks
#define __MEMORY_POOL_FREE_LIST_END			((uint16)0xFFFF)

/// Entries of the table that maps request sizes to pools: one per word, up to 512 bytes
#define __MEMORY_POOL_SIZE_LOOKUP_ENTRIES	(512 / 4 + 1)

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DATA
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

enum MemoryPoolSizes
{
	ePoolSize = 0,
	eBlockSize,
	eLastFreeBlock,
};

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DECLARATION
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/// Class MemoryPool
///
/// Inherits from Object
///
/// Implements a memory pool for dynamic object allocation.
singleton class MemoryPool : Object
{
	/// @protectedsection

	// The bookkeeping attributes go before the pools: the instance is in .sdata, which is
	// addressed relative to gp with 16-bit offsets, and the pools take tens of KB. Past
	// them, the compiler can't reach these attributes directly (and v810-gcc 4.7 even
	// crashes with "insn does not satisfy its constraints" trying to).

	/// Array of pointers to the beginning of each memory pool
	uint8* poolLocation[__MEMORY_POOLS];
	
	/// Mapping of memory pools to their block and total size
	uint16 poolSizes[__MEMORY_POOLS][2];
	
	/// Byte offset, within each pool, of the first block of its list of free blocks
	/// (__MEMORY_POOL_FREE_LIST_END if it is full). A free block keeps its first half-word
	/// at __MEMORY_FREE_BLOCK_FLAG and the offset of the next free block in its second one,
	/// where a used block keeps the index of its pool.
	uint16 poolFreeHead[__MEMORY_POOLS];

	/// For each request size in words ((bytes + 3) / 4), one plus the index of the pool with
	/// the smallest blocks that fit it (0 if none does); bigger requests search all the pools
	uint8 poolForSize[__MEMORY_POOL_SIZE_LOOKUP_ENTRIES];

	/// The actual blocks that constitute the memory pools
	// The transpiler splits the class' body at semicolons and this macro has none of its
	// own, so it must be followed by an attribute, never by a method
	__MEMORY_POOL_ARRAYS

	/// Array to keep track of which pools are being constantly overflown
	/// (past the pools because it is only touched when one is exhausted)
	uint8 poolOverflows[__MEMORY_POOLS];

	/// @publicsection

	/// Allocate a block big enough to hold the provided amount of bytes.
	/// @param numBytes: Total number of bytes to allocate
	/// @return A pointer to the allocated block
	static uint8* allocate(int32 numBytes);

	/// Free the memory block in which the provided object was allocated.
	/// @param object: Pointer to the memory block to free
	static void free(uint8* object);
	
	/// Print a resume of the memory usage.
	/// @param x: Screen x coordinate where to print
	/// @param y: Screen y coordinate where to print
	static void printResumedUsage(int32 x, int32 y);

	/// Print all the details of the memory usage.
	/// @param x: Screen x coordinate where to print
	/// @param y: Screen y coordinate where to print
	static void printDetailedUsage(int32 x, int32 y);
}

#endif
