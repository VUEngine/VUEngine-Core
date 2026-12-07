/*
 * VUEngine Core
 *
 * © Jorge Eremiev <jorgech3@gmail.com> and Christian Radke <c.radke@posteo.de>
 *
 * For the full copyright and license information, please view the LICENSE file
 * that was distributed with this source code.
 */

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// INCLUDES
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#include <string.h>

#include <Printer.h>
#include <DebugConfig.h>

#include "Object.h"

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' PUBLIC STATIC METHODS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

static Object Object::getCast(void* object, ClassPointer targetClassGetClassMethod, ClassPointer baseClassGetClassMethod)
{
	__CHECK_STACK_STATUS

	if(NULL == object)
	{
		return NULL;
	}

	NM_ASSERT(!isDeleted(object), "Object::getCast: call with deleted object");

	// Caller's registers, reported if a check below fails
	int32 lp __attribute__((unused)) = 0;
	int32 sp __attribute__((unused)) = 0;
	__CPU_GET_LINK_POINTER(lp);
	__CPU_GET_STACK_POINTER(sp);

	Hardware::suspendInterrupts();

#ifndef __SHIPPING
#ifndef __RELEASE
	if(isDeleted(object))
	{
		_exceptionLinkPointer = lp;

		_exceptionStackPointer = sp;
		Printer::setDebugMode();
		Printer::text("Object's address: ", 1, 15, NULL);
		Printer::hex((uint32)object, 18, 15, 8, NULL);
	
		NM_CAST_ASSERT(false, "Object::getCast: deleted object");
	}

	if(NULL == __VIRTUAL_CALL_ADDRESS(Object, getClassName, object))
	{
		_exceptionLinkPointer = lp;
		_exceptionStackPointer = sp;

		Printer::setDebugMode();
		Printer::text("Object's address: ", 1, 15, NULL);
		Printer::hex((uint32)object, 18, 15, 8, NULL);
	
		NM_CAST_ASSERT(false, "Object::getCast: null getClassName");
	}

	if(NULL == __VIRTUAL_CALL_ADDRESS(Object, getBaseClass, object))
	{
		_exceptionLinkPointer = lp;
		_exceptionStackPointer = sp;

		Printer::setDebugMode();
		Printer::text("Object's address: ", 1, 15, NULL);
		Printer::hex((uint32)object, 18, 15, 8, NULL);
	
		NM_CAST_ASSERT(false, "Object::getCast: null getBaseClass");
	}
#endif
#endif

	if(NULL == baseClassGetClassMethod)
	{
		if(targetClassGetClassMethod == (ClassPointer)__VIRTUAL_CALL_ADDRESS(Object, getBaseClass, object))
		{
			Hardware::resumeInterrupts();
			return object;
		}

		// Make my own virtual call, otherwise the macro will cause an infinite recursive call because of the
		// ObjectClass::getCast check
		baseClassGetClassMethod = (ClassPointer)__VIRTUAL_CALL_ADDRESS(Object, getBaseClass, object)(object);
	}

	// Walk up the object's class hierarchy until reaching the target class or Object
#ifdef __DEBUG
	for(int16 depth = 0; ; depth++)
#else
	for(;;)
#endif
	{
#ifdef __DEBUG
		// A hierarchy this deep means that some getBaseClass forms a cycle
		if(20 < depth)
		{
			_exceptionLinkPointer = lp;
			_exceptionStackPointer = sp;

			Printer::setDebugMode();
			Printer::text("Object's class: ", 1, 15, NULL);
			Printer::text(__GET_CLASS_NAME(object), 18, 15, NULL);
			Printer::text("Object's address: ", 1, 16, NULL);
			Printer::hex((uint32)object, 18, 16, 8, NULL);

			NM_CAST_ASSERT(false, "Object::getCast: infinite callback");
		}
#endif

		if
		(
			NULL == baseClassGetClassMethod
			||
			(
				(ClassPointer)&Object_getBaseClass == baseClassGetClassMethod
				&&
				(ClassPointer)&Object_getBaseClass != targetClassGetClassMethod
			)
		)
		{
			Hardware::resumeInterrupts();
			return NULL;
		}

		if(targetClassGetClassMethod == baseClassGetClassMethod)
		{
			Hardware::resumeInterrupts();
			return object;
		}

		baseClassGetClassMethod = (ClassPointer)baseClassGetClassMethod(object);
	}
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' PUBLIC METHODS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void Object::constructor()
{}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void Object::destructor()
{
	// Free the memory
#ifndef __BYPASS_MEMORY_MANAGER_WHEN_DELETING
	MemoryPool::free((void*)((uint32)this - __DYNAMIC_STRUCT_PAD));
#else
	*((uint32*)((uint32)this - __DYNAMIC_STRUCT_PAD)) = __MEMORY_FREE_BLOCK_FLAG;
#endif

	this = NULL;
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

bool Object::mutateTo(const void* targetClass)
{
	const struct Object_vTable* targetClassVTable = (const struct Object_vTable*)targetClass;
	const struct Object_vTable* thisVTable = (const struct Object_vTable*)this->vTable;
	
	if(targetClassVTable == thisVTable)
	{
		return true;
	}

	// Check that the sizes of the classes' instances are equal
	if(targetClassVTable->getSize(NULL) != thisVTable->getSize(NULL))
	{
		NM_ASSERT(false, "Object::mutateTo: trying to mutate between classes of different sizes");
		return false;
	}

	ClassPointer baseClassGetClassMethod = (ClassPointer)targetClassVTable->getBaseClass(NULL);

	while((ClassPointer)Object::getBaseClass != (ClassPointer)baseClassGetClassMethod)
	{
		if
		(
			(ClassPointer)thisVTable->getBaseClass == baseClassGetClassMethod
			||
			(ClassPointer)thisVTable->getBaseClass(NULL) == baseClassGetClassMethod
		)
		{
			this->vTable = (void*)targetClassVTable;
			return true;
		}

		baseClassGetClassMethod = (ClassPointer)baseClassGetClassMethod(NULL);
	}

	baseClassGetClassMethod = (ClassPointer)thisVTable->getBaseClass(NULL);
	
	while((ClassPointer)Object::getBaseClass != (ClassPointer)baseClassGetClassMethod)
	{
		if
		(
			(ClassPointer)targetClassVTable->getBaseClass == baseClassGetClassMethod
			||
			(ClassPointer)targetClassVTable->getBaseClass(NULL) == baseClassGetClassMethod
		)
		{
			this->vTable = (void*)targetClassVTable;
			return true;

		}

		baseClassGetClassMethod = (ClassPointer)baseClassGetClassMethod(NULL);
	}

#ifndef __RELEASE
	char errorMessage [200] = "Object::evolve: trying to convert a ";
	strcat(errorMessage, __GET_CLASS_NAME(this));
	strcat(errorMessage, " into ");
	strcat(errorMessage, targetClassVTable->getClassName(NULL));
	Error::triggerException(errorMessage, NULL);		
#endif

	return false;
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
