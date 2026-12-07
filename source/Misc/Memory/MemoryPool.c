/*
 * VUEngine Core
 *
 * © Jorge Eremiev <jorgech3@gmail.com> and Christian Radke <c.radke@posteo.de>
 *
 * For the full copyright and license information, please view the LICENSE file
 * that was distributed with memoryPool source code.
 */

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// INCLUDES
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#include <DebugConfig.h>
#include <Hardware.h>
#include <Printer.h>
#include <Singleton.h>
#include <Utilities.h>

#include "MemoryPool.h"

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' MACROS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

// Have to undefine these in order for the lp to not get corrupted by the checks on the memoryPool pointer
#undef ASSERT
#undef NM_ASSERT
#undef __SAFE_CAST

#define ASSERT(Statement, ...)
#define NM_ASSERT(Statement, ...)
#define __SAFE_CAST(ClassName, object) (ClassName)object

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' PUBLIC STATIC METHODS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

static uint8* MemoryPool::allocate(int32 numberOfBytes)
{
	MemoryPool memoryPool = MemoryPool::getInstance();

	NM_ASSERT(__SINGLETON_NOT_CONSTRUCTED != _singletonConstructed, "MemoryPool::allocate: no properly constructed yet");

#ifndef __SHIPPING
#ifndef __RELEASE
	int32 lp = 0;
	__CPU_GET_LINK_POINTER(lp);
#endif
#endif

	// Pool of the last successful allocation, used as the starting point of the next search.
	// Only updated on success, so it always remains a valid index.
	static uint16 lastPool = __MEMORY_POOLS >> 1;

	Hardware::suspendInterrupts();

	uint16 pool = lastPool;
	uint32 blockSize = memoryPool->poolSizes[pool][eBlockSize];

	if(blockSize > (uint32)numberOfBytes)
	{
		pool = __MEMORY_POOLS;
	}
	else
	{
		pool++;
	}

	while(0 != pool--)
	{
		blockSize = memoryPool->poolSizes[pool][eBlockSize];

		if((uint32)numberOfBytes > blockSize)
		{
			continue;
		}

		uint8* poolLocationStart = &memoryPool->poolLocation[pool][0];
		uint8* poolLocationLeft = memoryPool->poolLastFreeBlock[pool];
		uint8* poolLocationRight = poolLocationLeft + blockSize;
		uint8* poolLocationEnd = poolLocationStart + memoryPool->poolSizes[pool][ePoolSize] - blockSize;
		uint8* poolLocation = NULL;

		do
		{
			if(poolLocationRight <= poolLocationEnd)
			{
				if(__MEMORY_FREE_BLOCK_FLAG == *((uint16*)poolLocationRight))
				{
					poolLocation = poolLocationRight;
					break;
				}
				
				if(__MEMORY_FREE_BLOCK_FLAG == *((uint16*)poolLocationEnd))
				{
					poolLocation = poolLocationEnd;
					break;
				}

				poolLocationRight += blockSize;
				poolLocationEnd -= blockSize;
			}
			else
			{
				while(poolLocationLeft >= poolLocationStart)
				{
					if(__MEMORY_FREE_BLOCK_FLAG == *((uint16*)poolLocationLeft))
					{
						poolLocation = poolLocationLeft;
						break;
					}
					
					if(__MEMORY_FREE_BLOCK_FLAG == *((uint16*)poolLocationStart))
					{
						poolLocation = poolLocationStart;
						break;
					}

					poolLocationLeft -= blockSize;
					poolLocationStart += blockSize;
				}

				break;
			}

			if(poolLocationLeft >= poolLocationStart)
			{
				if(__MEMORY_FREE_BLOCK_FLAG == *((uint16*)poolLocationLeft))
				{
					poolLocation = poolLocationLeft;
					break;
				}
				
				if(__MEMORY_FREE_BLOCK_FLAG == *((uint16*)poolLocationStart))
				{
					poolLocation = poolLocationStart;
					break;
				}

				poolLocationLeft -= blockSize;
				poolLocationStart += blockSize;
			}
			else
			{
				while(poolLocationRight <= poolLocationEnd)
				{
					if(__MEMORY_FREE_BLOCK_FLAG == *((uint16*)poolLocationRight))
					{
						poolLocation = poolLocationRight;
						break;
					}
					
					if(__MEMORY_FREE_BLOCK_FLAG == *((uint16*)poolLocationEnd))
					{
						poolLocation = poolLocationEnd;
						break;
					}

					poolLocationRight += blockSize;
					poolLocationEnd -= blockSize;
				}

				break;
			}
		}
		while(true);
		// Keep looking for a free block on a bigger pool

		if(NULL != poolLocation)
		{
			*((uint16*)poolLocation) = __MEMORY_USED_BLOCK_FLAG;
#ifndef __BYPASS_MEMORY_MANAGER_WHEN_DELETING
			*((uint16*)poolLocation + 1) = (uint16)pool;
#endif
			memoryPool->poolLastFreeBlock[pool] = poolLocation;
			lastPool = pool;

			Hardware::resumeInterrupts();
			return poolLocation;
		}

		memoryPool->poolOverflows[pool]++;
	}

#ifndef __SHIPPING
	Printer::setDebugMode();
	Printer::clear();
	MemoryPool::printDetailedUsage(1, 8);
	Printer::text("Block's size requested: ", 20, 26, NULL);
	Printer::int32(numberOfBytes, 44, 26, NULL);
#ifndef __RELEASE
	Printer::text("Caller address: ", 20, 27, NULL);
	Printer::hex(lp, 36, 27, 8, NULL);
#endif

	Error::triggerException("MemoryPool::allocate: pool exhausted", NULL);		
#endif

	Hardware::resumeInterrupts();

	// Return designed address
	return NULL;
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

static void MemoryPool::free(uint8* object)
{
	MemoryPool memoryPool = MemoryPool::getInstance();

	NM_ASSERT(__SINGLETON_NOT_CONSTRUCTED != _singletonConstructed, "MemoryPool::free: no properly constructed yet");

	if(NULL == object)
	{
		return;
	}

	uint16 pool = *((uint16*)object + 1);

	if(__MEMORY_NO_POOL == pool)
	{
		// Static singletons don't live in the memory pool, so there is nothing to free.
		return;
	}

	// The ASSERT macros are disabled in this file, so this check must be explicit
	if(__MEMORY_POOLS <= pool)
	{
#ifndef __SHIPPING
		Error::triggerException("MemoryPool::free: invalid pool", NULL);
#endif
		return;
	}

#ifdef __DEBUG
	// Get the total objects in the pool
	uint32 numberOfBlocks = memoryPool->poolSizes[pool][ePoolSize] / memoryPool->poolSizes[pool][eBlockSize];

	Hardware::suspendInterrupts();

	// Look for the pool in which it is allocated
	for(uint32 i = 0, displacement = 0; i < numberOfBlocks; i++, displacement += memoryPool->poolSizes[pool][eBlockSize])
	{
		// If the object has been found
		if(object == &memoryPool->poolLocation[pool][displacement])
		{
			// Free the block
			memoryPool->poolLastFreeBlock[pool] = object;
			*(uint32*)object = __MEMORY_FREE_BLOCK_FLAG;

			Hardware::resumeInterrupts();
			return;
		}
	}

	Hardware::resumeInterrupts();

	Error::triggerException("MemoryPool::free: deleting something not allocated", NULL);
#else
	// Set address as free
	memoryPool->poolLastFreeBlock[pool] = object;
	*(uint32*)object = __MEMORY_FREE_BLOCK_FLAG;
#endif
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#ifndef __RELEASE
static void MemoryPool::printResumedUsage(int32 x, int32 y)
{
	MemoryPool memoryPool = MemoryPool::getInstance();

	uint32 originalY = y;
	uint32 i;
	uint32 totalUsedBlocks = 0;
	uint32 totalUsedBytes = 0;
	uint32 pool;
	uint32 displacement = 0;

	Printer::text("MEMORY:", x, y, NULL);
	uint32 poolSize = MemoryPool::getPoolSize(memoryPool);
	Printer::text("Total: ", x, ++y, NULL);
	Printer::int32(poolSize, x + 12 - Math::getDigitsCount(poolSize), y++, NULL);

	for(y += 2, pool = 0; pool < __MEMORY_POOLS; pool++)
	{
		uint32 totalBlocks = memoryPool->poolSizes[pool][ePoolSize] / memoryPool->poolSizes[pool][eBlockSize];
		for(displacement = 0, i = 0, totalUsedBlocks = 0 ; i < totalBlocks; i++, displacement += memoryPool->poolSizes[pool][eBlockSize])
		{
			if(memoryPool->poolLocation[pool][displacement])
			{
				totalUsedBlocks++;
			}
		}

		totalUsedBytes += totalUsedBlocks * memoryPool->poolSizes[pool][eBlockSize];

		uint32 usedBlocksPercentage = (100 * totalUsedBlocks) / totalBlocks;

		Printer::text("           ", x, originalY + 3 + pool, NULL);

		if(__MEMORY_POOL_WARNING_THRESHOLD < usedBlocksPercentage)
		{
			Printer::int32(memoryPool->poolSizes[pool][eBlockSize], x, y, NULL);
			Printer::int32(usedBlocksPercentage, x + 11 - Math::getDigitsCount(usedBlocksPercentage), y, NULL);
			Printer::text("% ", x + 11, y++, NULL);
		}

		totalUsedBlocks = 0 ;
	}

	y = originalY;
	int32 usedBytesPercentage = (100 * totalUsedBytes) / poolSize;
	Printer::int32(usedBytesPercentage, x + 11 - Math::getDigitsCount(usedBytesPercentage), y, NULL);
	Printer::text("% ", x + 11, y++, NULL);
	Printer::text("Used: ", x, ++y, NULL);
	Printer::int32(totalUsedBytes, x + 12 - Math::getDigitsCount(totalUsedBytes), y++, NULL);
}
#endif

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#ifndef __SHIPPING
static void MemoryPool::printDetailedUsage(int32 x, int32 y)
{
	MemoryPool memoryPool = MemoryPool::getInstance();

	uint32 i;
	uint32 totalUsedBlocks = 0;
	uint32 totalUsedBytes = 0;
	uint32 pool;
	uint32 displacement = 0;

	Printer::text("MEMORY POOLS STATUS", x, y++, NULL);

	Printer::text("Pool Free Used Over", x, ++y, NULL);
	Printer::text("\x08\x08\x08\x08\x08\x08\x08\x08\x08\x08\x08\x08\x08\x08\x08\x08\x08\x08", x, ++y, NULL);

	for(pool = 0; pool < __MEMORY_POOLS; pool++)
	{
		uint32 totalBlocks = memoryPool->poolSizes[pool][ePoolSize] / memoryPool->poolSizes[pool][eBlockSize];
		for(displacement = 0, i = 0, totalUsedBlocks = 0 ; i < totalBlocks; i++, displacement += memoryPool->poolSizes[pool][eBlockSize])
		{
			if(*((uint32*)&memoryPool->poolLocation[pool][displacement]))
			{
				totalUsedBlocks++;
			}
		}

		totalUsedBytes += totalUsedBlocks * memoryPool->poolSizes[pool][eBlockSize];

		Printer::text("	                   ", x, ++y, NULL);
		Printer::int32(memoryPool->poolSizes[pool][eBlockSize],  x, y, NULL);
		Printer::int32(memoryPool->poolSizes[pool][ePoolSize] / memoryPool->poolSizes[pool][eBlockSize] - totalUsedBlocks, x + 5, y, NULL);
		Printer::int32(totalUsedBlocks, x + 10, y, NULL);

		int32 usedBlocksPercentage = (100 * totalUsedBlocks) / totalBlocks;
		Printer::int32(usedBlocksPercentage, x + 17 - Math::getDigitsCount(usedBlocksPercentage), y, NULL);
		Printer::text("% ", x + 17, y, NULL);

		Printer::int32(memoryPool->poolOverflows[pool], x + 19, y, NULL);

		totalUsedBlocks = 0 ;
	}

	++y;
	uint32 poolSize = MemoryPool::getPoolSize(memoryPool);
	Printer::text("Pool size: ", x, ++y, NULL);
	Printer::int32(poolSize, x + 18 - Math::getDigitsCount(poolSize), y, NULL);

	Printer::text("Pool usage: ", x, ++y, NULL);
	Printer::int32(totalUsedBytes, x + 18 - Math::getDigitsCount(totalUsedBytes), y++, NULL);

	uint32 usedBytesPercentage = (100 * totalUsedBytes) / poolSize;
	Printer::int32(usedBytesPercentage, x + 17 - Math::getDigitsCount(usedBytesPercentage), y, NULL);
	Printer::text("% ", x + 17, y++, NULL);
}
#endif

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' PRIVATE METHODS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void MemoryPool::constructor()
{
	// Always explicitly call the base's constructor 
	Base::constructor();

	MemoryPool::reset(this);
	MemoryPool::cleanUp(this);
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

 void MemoryPool::destructor()
{
	// Always explicitly call the base's destructor 
	Base::destructor();
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void MemoryPool::reset()
{
	uint32 pool = 0;
	uint32 i;

	// Initialize pool's sizes and pointers
	__SET_MEMORY_POOL_ARRAYS

	// Clear all memory pool entries (byte by byte: a word write at every byte offset would
	// write 3 bytes past the end of each pool on CPUs that allow unaligned accesses)
	for(pool = 0; pool < __MEMORY_POOLS; pool++)
	{
		for(i = 0; i < this->poolSizes[pool][ePoolSize]; i++)
		{
			this->poolLocation[pool][i] = __MEMORY_FREE_BLOCK_FLAG;
		}
	}
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void MemoryPool::cleanUp()
{
	uint32 pool = 0;

	// Clear all memory pool entries
	for(pool = 0; pool < __MEMORY_POOLS; pool++)
	{
		uint32 i = 0;
		for(; i < this->poolSizes[pool][ePoolSize]; i += this->poolSizes[pool][eBlockSize])
		{
			if(!*((uint32*)&this->poolLocation[pool][i]))
			{
				uint32 j = i;
				for(; j < i + this->poolSizes[pool][eBlockSize]; j++)
				{
					this->poolLocation[pool][j] = 0;
				}
			}
		}
	}
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

uint32 MemoryPool::getPoolSize()
{
	uint32 size = 0;
	uint32 pool = 0;

	// Clear all allocable objects usage
	for(pool = 0; pool < __MEMORY_POOLS; pool++)
	{
		size += this->poolSizes[pool][ePoolSize];
	}

	return size;
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
