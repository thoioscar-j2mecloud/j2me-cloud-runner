package org.objectweb.asm;

import java.lang.reflect.Field;

/**
 * Override of ASM 3.x MethodAdapter placed ahead of freej2me.jar on the classpath.
 * Ensures FreeJ2ME's ClassWriter(COMPUTE_MAXS) never shrinks maxStack/maxLocals below
 * the original classfile values on obfuscated/patched methods (e.g. ZKM dead-code traps
 * starting with early return), preventing VerifyError: Stack size too large.
 */
public class MethodAdapter implements MethodVisitor {
    protected MethodVisitor mv;

    private static final Field MW_MAX_STACK;
    private static final Field MW_MAX_LOCALS;

    static {
        Field stackField = null;
        Field localsField = null;
        try {
            stackField = MethodWriter.class.getDeclaredField("maxStack");
            stackField.setAccessible(true);
            localsField = MethodWriter.class.getDeclaredField("maxLocals");
            localsField.setAccessible(true);
        } catch (Throwable ignored) {
        }
        MW_MAX_STACK = stackField;
        MW_MAX_LOCALS = localsField;
    }

    public MethodAdapter(MethodVisitor mv) {
        this.mv = mv;
    }

    private static void preserveMinimumMaxs(MethodVisitor target, int origMaxStack, int origMaxLocals) {
        if (target instanceof MethodWriter && MW_MAX_STACK != null && MW_MAX_LOCALS != null) {
            try {
                int computedStack = MW_MAX_STACK.getInt(target);
                if (origMaxStack > computedStack) {
                    MW_MAX_STACK.setInt(target, origMaxStack);
                }
                int computedLocals = MW_MAX_LOCALS.getInt(target);
                if (origMaxLocals > computedLocals) {
                    MW_MAX_LOCALS.setInt(target, origMaxLocals);
                }
            } catch (Throwable ignored) {
            }
        }
    }

    @Override
    public AnnotationVisitor visitAnnotationDefault() {
        return mv.visitAnnotationDefault();
    }

    @Override
    public AnnotationVisitor visitAnnotation(String desc, boolean visible) {
        return mv.visitAnnotation(desc, visible);
    }

    @Override
    public AnnotationVisitor visitParameterAnnotation(int parameter, String desc, boolean visible) {
        return mv.visitParameterAnnotation(parameter, desc, visible);
    }

    @Override
    public void visitAttribute(Attribute attr) {
        mv.visitAttribute(attr);
    }

    @Override
    public void visitCode() {
        mv.visitCode();
    }

    @Override
    public void visitFrame(int type, int nLocal, Object[] local, int nStack, Object[] stack) {
        mv.visitFrame(type, nLocal, local, nStack, stack);
    }

    @Override
    public void visitInsn(int opcode) {
        mv.visitInsn(opcode);
    }

    @Override
    public void visitIntInsn(int opcode, int operand) {
        mv.visitIntInsn(opcode, operand);
    }

    @Override
    public void visitVarInsn(int opcode, int var) {
        mv.visitVarInsn(opcode, var);
    }

    @Override
    public void visitTypeInsn(int opcode, String type) {
        mv.visitTypeInsn(opcode, type);
    }

    @Override
    public void visitFieldInsn(int opcode, String owner, String name, String desc) {
        mv.visitFieldInsn(opcode, owner, name, desc);
    }

    @Override
    public void visitMethodInsn(int opcode, String owner, String name, String desc) {
        mv.visitMethodInsn(opcode, owner, name, desc);
    }

    @Override
    public void visitJumpInsn(int opcode, Label label) {
        mv.visitJumpInsn(opcode, label);
    }

    @Override
    public void visitLabel(Label label) {
        mv.visitLabel(label);
    }

    @Override
    public void visitLdcInsn(Object cst) {
        mv.visitLdcInsn(cst);
    }

    @Override
    public void visitIincInsn(int var, int increment) {
        mv.visitIincInsn(var, increment);
    }

    @Override
    public void visitTableSwitchInsn(int min, int max, Label dflt, Label[] labels) {
        mv.visitTableSwitchInsn(min, max, dflt, labels);
    }

    @Override
    public void visitLookupSwitchInsn(Label dflt, int[] keys, Label[] labels) {
        mv.visitLookupSwitchInsn(dflt, keys, labels);
    }

    @Override
    public void visitMultiANewArrayInsn(String desc, int dims) {
        mv.visitMultiANewArrayInsn(desc, dims);
    }

    @Override
    public void visitTryCatchBlock(Label start, Label end, Label handler, String type) {
        mv.visitTryCatchBlock(start, end, handler, type);
    }

    @Override
    public void visitLocalVariable(String name, String desc, String signature, Label start, Label end, int index) {
        mv.visitLocalVariable(name, desc, signature, start, end, index);
    }

    @Override
    public void visitLineNumber(int line, Label start) {
        mv.visitLineNumber(line, start);
    }

    @Override
    public void visitMaxs(int maxStack, int maxLocals) {
        mv.visitMaxs(maxStack, maxLocals);
        preserveMinimumMaxs(mv, maxStack, maxLocals);
    }

    @Override
    public void visitEnd() {
        mv.visitEnd();
    }
}
