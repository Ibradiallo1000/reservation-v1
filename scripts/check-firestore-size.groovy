// Offline release check. Classpath and supported versions are documented in the release plan.
import com.google.firebase.rules.lang.CompileResult
import com.google.firebase.rules.lang.FirebaseRulesProtoCompiler
import com.google.firebase.rules.lang.common.FirebaseRulesLangOptions
import com.google.firebase.rules.runtime.v1.RulesetAst
import com.google.firebase.rules.v1.Source
import java.lang.invoke.MethodHandles
import java.lang.invoke.MethodType

def file = new File(args ? args[0] : 'firestore.rules')
def bytes = file.bytes
def compiler = FirebaseRulesProtoCompiler.createStandalone(
    FirebaseRulesLangOptions.builder().allowTernaryOperator(true).allowLetBindings(true).build())
def source = Source.newBuilder().addFiles(com.google.firebase.rules.v1.File.newBuilder()
    .setName('firestore.rules').setContent(new String(bytes, 'UTF-8'))).build()
def result = compiler.compile(source)

// Resolve only the two AST methods. The emulator omits optional CEL classes.
def readResult = { String method, Class type ->
    MethodHandles.lookup().findVirtual(CompileResult, method, MethodType.methodType(type))
        .invokeWithArguments([result])
}
def issues = readResult('getIssues', List)
issues.each { println it.description }
if (issues) throw new IllegalStateException('Review compiler diagnostics before publication')

// Firestore executable V1 retains the source position on each allow expression.
def executable
executable = { message, keepPosition = false ->
    def builder = message.toBuilder()
    message.allFields.each { field, value ->
        if (field.name == 'source_position' && !keepPosition) {
            builder.clearField(field)
        } else if (field.javaType.toString() == 'MESSAGE') {
            if (field.repeated) {
                value.eachWithIndex { entry, i -> builder.setRepeatedField(field, i, executable(entry)) }
            } else {
                builder.setField(field, executable(value, field.name == 'allow'))
            }
        }
    }
    builder.build()
}
def size = executable(readResult('getRulesetAst', RulesetAst)).serializedSize
def sha = java.security.MessageDigest.getInstance('SHA-256').digest(bytes).encodeHex()
println "SHA-256 ${sha} | V1 local ${size} bytes | target 220000 | Firebase <256000"
if (size <= 0 || size > 220000 || bytes.length > 262144) {
    throw new IllegalStateException('Stop before publishing Firestore rules')
}
