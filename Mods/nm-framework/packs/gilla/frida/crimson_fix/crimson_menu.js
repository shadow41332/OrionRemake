'use strict';
// Universal Gilla anti-cheat bypass + root hide
// Auto-discovers IL2CPP exports by ARM64 pattern matching.
// No hardcoded export names - works on ANY build.
(function() {
var TAG = '[gilla-bypass]';
var NULL = ptr(0);

// ========== PHASE 1: Wait for libil2cpp.so ==========
var pollTimer = setInterval(function() {
  var mod = Process.findModuleByName('libil2cpp.so');
  if (!mod) return;
  clearInterval(pollTimer);
  console.log(TAG + ' libil2cpp.so at ' + mod.base + ' size=' + mod.size);
  try {
    bootstrap(mod);
  } catch(e) {
    console.log(TAG + ' bootstrap error: ' + e);
    console.log(TAG + ' stack: ' + (e.stack || ''));
  }
}, 200);
setTimeout(function() { clearInterval(pollTimer); }, 30000);

// ========== PHASE 2: Discover IL2CPP exports ==========
function bootstrap(mod) {
  var exports = mod.enumerateExports();
  console.log(TAG + ' total exports: ' + exports.length);

  // Filter obfuscated function exports
  var candidates = [];
  for (var i = 0; i < exports.length; i++) {
    var ex = exports[i];
    if (ex.type !== 'function') continue;
    var n = ex.name;
    if (n.length < 6 || n.length > 20) continue;
    if (n.indexOf('_Z') === 0 || n.indexOf('__') === 0) continue;
    if (n.indexOf('System') === 0 || n.indexOf('Unity') === 0) continue;
    if (n.indexOf('JNI') === 0 || n.indexOf('Java_') === 0) continue;
    if (n.indexOf('Dll') === 0 || n.indexOf('mono') === 0) continue;
    if (n.indexOf('il2cpp_') === 0) {
      // Standard il2cpp export - use directly
      continue;
    }
    // Check for mixed case (obfuscated pattern)
    if (/[a-z]/.test(n) && /[A-Z]/.test(n)) {
      candidates.push(ex);
    }
  }
  console.log(TAG + ' obfuscated candidates: ' + candidates.length);

  // Find il2cpp_domain_get: tiny getter (ADRP + LDR + RET)
  var tinyGetters = [];
  for (var g = 0; g < candidates.length; g++) {
    try {
      var bytes = candidates[g].address.readByteArray(16);
      var view = new DataView(bytes);
      var inst0 = view.getUint32(0, true);
      var inst1 = view.getUint32(4, true);
      var inst2 = view.getUint32(8, true);
      var inst3 = view.getUint32(12, true);
      var isAdrp = (inst0 & 0x9F000000) === 0x90000000;
      if (isAdrp && inst2 === 0xD65F03C0) {
        tinyGetters.push({ idx: g, addr: candidates[g].address, name: candidates[g].name, size: 3 });
      } else if (isAdrp && inst3 === 0xD65F03C0) {
        tinyGetters.push({ idx: g, addr: candidates[g].address, name: candidates[g].name, size: 4 });
      }
    } catch(e) {}
  }
  console.log(TAG + ' tiny getters found: ' + tinyGetters.length);

  // Test tiny getters to find il2cpp_domain_get
  var domainGetAddr = null;
  var domainPtr = null;
  for (var t = 0; t < tinyGetters.length; t++) {
    try {
      var fn = new NativeFunction(tinyGetters[t].addr, 'pointer', []);
      var r1 = fn();
      if (r1.isNull()) continue;
      // Must be readable
      try { Memory.readPointer(r1); } catch(e) { continue; }
      // Must return same value (stable global)
      var r2 = fn();
      if (!r1.equals(r2)) continue;
      // Must not be in libil2cpp.so range (it returns a heap/data pointer)
      var offset = r1.sub(mod.base).toInt32();
      if (offset >= 0 && offset < mod.size) {
        // Points inside the module - could be a vtable or code ptr, skip
        continue;
      }
      // Good candidate - the domain is a heap object
      console.log(TAG + ' domain_get candidate: ' + tinyGetters[t].name + ' -> ' + r1);
      domainGetAddr = tinyGetters[t].addr;
      domainPtr = r1;
      break;
    } catch(e) {}
  }

  if (!domainGetAddr) {
    // Try ALL tiny getters including those pointing inside module
    for (var t2 = 0; t2 < tinyGetters.length; t2++) {
      try {
        var fn2 = new NativeFunction(tinyGetters[t2].addr, 'pointer', []);
        var r3 = fn2();
        if (r3.isNull()) continue;
        try { Memory.readPointer(r3); } catch(e) { continue; }
        var r4 = fn2();
        if (!r3.equals(r4)) continue;
        console.log(TAG + ' domain_get fallback candidate: ' + tinyGetters[t2].name + ' -> ' + r3);
        domainGetAddr = tinyGetters[t2].addr;
        domainPtr = r3;
        break;
      } catch(e) {}
    }
  }

  if (!domainPtr) {
    console.log(TAG + ' FAILED: could not find il2cpp_domain_get');
    return;
  }
  console.log(TAG + ' domain_get FOUND: ' + domainPtr);

  // Find il2cpp_domain_get_assemblies(domain, &size) -> pointer
  // Signature: takes 2 pointers, writes count to second arg
  var asmListAddr = null;
  var asmCount = 0;
  var asmArrayPtr = null;
  var sizeAlloc = Memory.alloc(8);
  for (var a = 0; a < candidates.length; a++) {
    try {
      sizeAlloc.writeU64(0);
      var fn3 = new NativeFunction(candidates[a].address, 'pointer', ['pointer', 'pointer']);
      var result = fn3(domainPtr, sizeAlloc);
      var sz = sizeAlloc.readU32();
      if (result.isNull()) continue;
      if (sz < 5 || sz > 500) continue;
      // Verify: read first pointer in array
      try {
        var firstAsm = result.readPointer();
        if (firstAsm.isNull()) continue;
        Memory.readPointer(firstAsm);
      } catch(e) { continue; }
      console.log(TAG + ' domain_get_assemblies FOUND: count=' + sz + ' array=' + result);
      asmListAddr = candidates[a].address;
      asmCount = sz;
      asmArrayPtr = result;
      break;
    } catch(e) {}
  }

  if (!asmArrayPtr) {
    console.log(TAG + ' FAILED: could not find il2cpp_domain_get_assemblies');
    return;
  }

  // Find il2cpp_assembly_get_image(assembly) -> image
  // Takes 1 pointer, returns non-null pointer
  var firstAsm2 = asmArrayPtr.readPointer();
  var asmGetImageAddr = null;
  var testImage = null;
  for (var b = 0; b < candidates.length; b++) {
    if (candidates[b].address.equals(domainGetAddr)) continue;
    if (candidates[b].address.equals(asmListAddr)) continue;
    try {
      var fn4 = new NativeFunction(candidates[b].address, 'pointer', ['pointer']);
      var img = fn4(firstAsm2);
      if (img.isNull()) continue;
      try { Memory.readPointer(img); } catch(e) { continue; }
      // Image should not equal the assembly itself
      if (img.equals(firstAsm2)) continue;
      // Verify it has reasonable structure
      asmGetImageAddr = candidates[b].address;
      testImage = img;
      // Don't break - we need to verify this is actually assembly_get_image
      // by checking if image_get_class_count works on it
      break;
    } catch(e) {}
  }

  // Find il2cpp_image_get_class_count(image) -> int
  var imgGetCountAddr = null;
  var testClassCount = 0;
  if (testImage) {
    for (var c = 0; c < candidates.length; c++) {
      if (candidates[c].address.equals(domainGetAddr)) continue;
      if (candidates[c].address.equals(asmListAddr)) continue;
      if (candidates[c].address.equals(asmGetImageAddr)) continue;
      try {
        var fn5 = new NativeFunction(candidates[c].address, 'uint32', ['pointer']);
        var count = fn5(testImage);
        if (count < 1 || count > 50000) continue;
        console.log(TAG + ' image_get_class_count candidate: ' + candidates[c].name + ' count=' + count);
        imgGetCountAddr = candidates[c].address;
        testClassCount = count;
        break;
      } catch(e) {}
    }
  }

  // Find il2cpp_image_get_class(image, index) -> class
  var imgGetClassAddr = null;
  var testClass = null;
  if (testImage && testClassCount > 0) {
    for (var d = 0; d < candidates.length; d++) {
      if (candidates[d].address.equals(domainGetAddr)) continue;
      if (candidates[d].address.equals(asmListAddr)) continue;
      if (candidates[d].address.equals(asmGetImageAddr)) continue;
      if (candidates[d].address.equals(imgGetCountAddr)) continue;
      try {
        var fn6 = new NativeFunction(candidates[d].address, 'pointer', ['pointer', 'uint32']);
        var klass = fn6(testImage, 0);
        if (klass.isNull()) continue;
        try { Memory.readPointer(klass); } catch(e) { continue; }
        // Try index 1 too
        var klass2 = fn6(testImage, 1);
        if (klass2.isNull()) continue;
        if (klass.equals(klass2)) continue; // Different classes should be different pointers
        imgGetClassAddr = candidates[d].address;
        testClass = klass;
        console.log(TAG + ' image_get_class candidate: ' + candidates[d].name);
        break;
      } catch(e) {}
    }
  }

  // Find il2cpp_class_get_name(class) -> char*
  var classGetNameAddr = null;
  if (testClass) {
    for (var e2 = 0; e2 < candidates.length; e2++) {
      if (candidates[e2].address.equals(domainGetAddr)) continue;
      if (candidates[e2].address.equals(asmListAddr)) continue;
      if (candidates[e2].address.equals(asmGetImageAddr)) continue;
      if (candidates[e2].address.equals(imgGetCountAddr)) continue;
      if (candidates[e2].address.equals(imgGetClassAddr)) continue;
      try {
        var fn7 = new NativeFunction(candidates[e2].address, 'pointer', ['pointer']);
        var namePtr = fn7(testClass);
        if (namePtr.isNull()) continue;
        var nameStr = namePtr.readUtf8String();
        if (!nameStr || nameStr.length < 1 || nameStr.length > 200) continue;
        // Must be ASCII-ish class name
        if (!/^[A-Za-z_]/.test(nameStr)) continue;
        console.log(TAG + ' class_get_name candidate: ' + candidates[e2].name + ' -> "' + nameStr + '"');
        classGetNameAddr = candidates[e2].address;
        break;
      } catch(e) {}
    }
  }

  // Find il2cpp_class_get_namespace(class) -> char*
  var classGetNsAddr = null;
  if (testClass && classGetNameAddr) {
    for (var f = 0; f < candidates.length; f++) {
      if (candidates[f].address.equals(domainGetAddr)) continue;
      if (candidates[f].address.equals(asmListAddr)) continue;
      if (candidates[f].address.equals(asmGetImageAddr)) continue;
      if (candidates[f].address.equals(imgGetCountAddr)) continue;
      if (candidates[f].address.equals(imgGetClassAddr)) continue;
      if (candidates[f].address.equals(classGetNameAddr)) continue;
      try {
        var fn8 = new NativeFunction(candidates[f].address, 'pointer', ['pointer']);
        var nsPtr = fn8(testClass);
        if (nsPtr.isNull()) continue;
        var nsStr = nsPtr.readUtf8String();
        if (nsStr === null || nsStr === undefined) continue;
        // Namespace can be empty string
        if (nsStr.length > 200) continue;
        if (nsStr.length > 0 && !/^[A-Za-z_]/.test(nsStr)) continue;
        console.log(TAG + ' class_get_namespace candidate: ' + candidates[f].name + ' -> "' + nsStr + '"');
        classGetNsAddr = candidates[f].address;
        break;
      } catch(e) {}
    }
  }

  // Find il2cpp_class_get_methods(class, &iter) -> MethodInfo*
  var classGetMethodsAddr = null;
  if (testClass) {
    var iterAlloc = Memory.alloc(8);
    for (var g2 = 0; g2 < candidates.length; g2++) {
      if (candidates[g2].address.equals(domainGetAddr)) continue;
      if (candidates[g2].address.equals(asmListAddr)) continue;
      if (candidates[g2].address.equals(asmGetImageAddr)) continue;
      if (candidates[g2].address.equals(imgGetCountAddr)) continue;
      if (candidates[g2].address.equals(imgGetClassAddr)) continue;
      if (candidates[g2].address.equals(classGetNameAddr)) continue;
      if (candidates[g2].address.equals(classGetNsAddr)) continue;
      try {
        iterAlloc.writeU64(0);
        var fn9 = new NativeFunction(candidates[g2].address, 'pointer', ['pointer', 'pointer']);
        var method = fn9(testClass, iterAlloc);
        if (method.isNull()) continue;
        try { Memory.readPointer(method); } catch(e) { continue; }
        // Get next method to verify iteration
        var method2 = fn9(testClass, iterAlloc);
        // Either another method or null (end of list) - both OK
        console.log(TAG + ' class_get_methods candidate: ' + candidates[g2].name);
        classGetMethodsAddr = candidates[g2].address;
        break;
      } catch(e) {}
    }
  }

  // Find il2cpp_method_get_name(method) -> char*
  var methodGetNameAddr = null;
  if (testClass && classGetMethodsAddr) {
    var iterAlloc2 = Memory.alloc(8);
    iterAlloc2.writeU64(0);
    var getMethods = new NativeFunction(classGetMethodsAddr, 'pointer', ['pointer', 'pointer']);
    var testMethod = getMethods(testClass, iterAlloc2);
    if (!testMethod.isNull()) {
      for (var h = 0; h < candidates.length; h++) {
        if (candidates[h].address.equals(classGetNameAddr)) continue;
        if (candidates[h].address.equals(classGetNsAddr)) continue;
        if (candidates[h].address.equals(classGetMethodsAddr)) continue;
        try {
          var fn10 = new NativeFunction(candidates[h].address, 'pointer', ['pointer']);
          var mnamePtr = fn10(testMethod);
          if (mnamePtr.isNull()) continue;
          var mnameStr = mnamePtr.readUtf8String();
          if (!mnameStr || mnameStr.length < 1 || mnameStr.length > 200) continue;
          if (!/^[A-Za-z._<]/.test(mnameStr)) continue;
          // Verify on a second method
          var testMethod2 = getMethods(testClass, iterAlloc2);
          if (!testMethod2.isNull()) {
            var mname2 = fn10(testMethod2).readUtf8String();
            if (mname2 && mname2 !== mnameStr) {
              console.log(TAG + ' method_get_name FOUND: ' + candidates[h].name + ' -> "' + mnameStr + '", "' + mname2 + '"');
              methodGetNameAddr = candidates[h].address;
              break;
            }
          }
        } catch(e) {}
      }
    }
  }

  // Check we have everything needed
  if (!classGetNameAddr || !classGetMethodsAddr || !methodGetNameAddr) {
    console.log(TAG + ' FAILED: missing critical functions');
    console.log(TAG + '   domain_get=' + (domainGetAddr ? 'OK' : 'MISSING'));
    console.log(TAG + '   domain_get_assemblies=' + (asmListAddr ? 'OK' : 'MISSING'));
    console.log(TAG + '   assembly_get_image=' + (asmGetImageAddr ? 'OK' : 'MISSING'));
    console.log(TAG + '   image_get_class_count=' + (imgGetCountAddr ? 'OK' : 'MISSING'));
    console.log(TAG + '   image_get_class=' + (imgGetClassAddr ? 'OK' : 'MISSING'));
    console.log(TAG + '   class_get_name=' + (classGetNameAddr ? 'OK' : 'MISSING'));
    console.log(TAG + '   class_get_namespace=' + (classGetNsAddr ? 'OK' : 'MISSING'));
    console.log(TAG + '   class_get_methods=' + (classGetMethodsAddr ? 'OK' : 'MISSING'));
    console.log(TAG + '   method_get_name=' + (methodGetNameAddr ? 'OK' : 'MISSING'));
    return;
  }

  console.log(TAG + ' all critical IL2CPP functions discovered');

  // ========== PHASE 3: Build API wrappers ==========
  var il2cpp = {
    domain_get: new NativeFunction(domainGetAddr, 'pointer', []),
    domain_get_assemblies: new NativeFunction(asmListAddr, 'pointer', ['pointer', 'pointer']),
    assembly_get_image: new NativeFunction(asmGetImageAddr, 'pointer', ['pointer']),
    image_get_class_count: new NativeFunction(imgGetCountAddr, 'uint32', ['pointer']),
    image_get_class: new NativeFunction(imgGetClassAddr, 'pointer', ['pointer', 'uint32']),
    class_get_name: new NativeFunction(classGetNameAddr, 'pointer', ['pointer']),
    class_get_namespace: new NativeFunction(classGetNsAddr, 'pointer', ['pointer']),
    class_get_methods: new NativeFunction(classGetMethodsAddr, 'pointer', ['pointer', 'pointer']),
    method_get_name: new NativeFunction(methodGetNameAddr, 'pointer', ['pointer'])
  };

  function getClassName(klass) {
    try { return il2cpp.class_get_name(klass).readUtf8String(); } catch(e) { return null; }
  }
  function getClassNamespace(klass) {
    try { return il2cpp.class_get_namespace(klass).readUtf8String(); } catch(e) { return ''; }
  }
  function getMethodName(method) {
    try { return il2cpp.method_get_name(method).readUtf8String(); } catch(e) { return null; }
  }

  // Find a class by name across all assemblies
  function findClass(name) {
    var domain = il2cpp.domain_get();
    var sizeAlloc2 = Memory.alloc(8);
    sizeAlloc2.writeU64(0);
    var asmArray = il2cpp.domain_get_assemblies(domain, sizeAlloc2);
    var asmCnt = sizeAlloc2.readU32();
    for (var ai = 0; ai < asmCnt; ai++) {
      var asm2 = asmArray.add(ai * Process.pointerSize).readPointer();
      if (asm2.isNull()) continue;
      var image = il2cpp.assembly_get_image(asm2);
      if (image.isNull()) continue;
      var clsCnt = il2cpp.image_get_class_count(image);
      for (var ci = 0; ci < clsCnt; ci++) {
        var klass = il2cpp.image_get_class(image, ci);
        if (klass.isNull()) continue;
        var cn = getClassName(klass);
        if (cn === name) return klass;
      }
    }
    return null;
  }

  // Get all methods of a class as {name, ptr, methodInfo}
  function getClassMethods(klass) {
    var methods = [];
    var iter = Memory.alloc(8);
    iter.writeU64(0);
    while (true) {
      var m = il2cpp.class_get_methods(klass, iter);
      if (m.isNull()) break;
      var mname = getMethodName(m);
      // MethodInfo->methodPointer is at offset 0
      var funcPtr = m.readPointer();
      methods.push({ name: mname, methodInfo: m, funcPtr: funcPtr });
    }
    return methods;
  }

  // Swap a method's implementation with a no-op or custom return
  function swapMethod(methodInfo, newImpl) {
    var page = methodInfo.and(ptr(0xFFFFFFFFFFFFF000));
    try {
      Memory.protect(page, 4096, 'rwx');
    } catch(e) {
      try { Memory.protect(page, 4096, 'rw-'); } catch(e2) {}
    }
    methodInfo.writePointer(newImpl);
  }

  // ========== PHASE 4: Patch anti-cheat ==========
  console.log(TAG + ' scanning for anti-cheat classes...');

  var acClasses = [
    'GillaIntegrity', 'GillaCodeCheck', 'GillaAntiCheat', 'GillaCloud',
    'GillaModeration', 'ShiftAuth', 'GillaSceneGuard', 'GillaNetWatch',
    'GillaIntegrityWatch', 'GillaBanHammer', 'GillaBotReport',
    'GillaRoundCheck', 'GillaReviewBoard', 'GillaMarks',
    'GillaOfflineReport'
  ];

  // Methods that return bool - make them return false
  var boolFalseMethods = [
    'get_Enabled', 'IsTampered', 'IsRooted', 'IsFridaRunning',
    'IsInjected', 'IsModified', 'IsDebuggerAttached', 'HasCheatTool',
    'get_IsRooted', 'get_IsFrida', 'get_IsInjected', 'get_HasRoot',
    'get_HasFrida', 'get_HasInjector', 'get_HasCheat', 'get_Detected',
    'get_FridaDetected', 'get_RootDetected', 'get_InjectionDetected',
    'get_ModDetected', 'get_IsActive', 'get_Flagged', 'get_Triggered',
    'CheckRoot', 'CheckFrida', 'CheckInjection', 'CheckIntegrity',
    'DetectRoot', 'DetectFrida', 'DetectInjection', 'DetectCheat',
    'ScanRoot', 'ScanFrida', 'ScanPaths', 'ScanFiles',
    'ScanProcess', 'ScanPorts', 'ScanLibs', 'ScanThreads',
    'Verify', 'Validate', 'Authenticate'
  ];

  // Methods that should be no-ops (void return)
  var noopMethods = [
    'Disable', 'SkipChecks', 'ClearFlags', 'Report', 'Ban',
    'Kick', 'Disconnect', 'FlagUser', 'SendReport', 'LogViolation',
    'OnDetected', 'OnRootDetected', 'OnFridaDetected', 'OnCheatDetected',
    'StartMonitoring', 'StopMonitoring', 'Initialize', 'Init',
    'StartScan', 'ScheduleScan', 'RunChecks', 'PerformCheck',
    'Enable', 'Activate', 'TriggerBan', 'EnforceBan'
  ];

  // Methods that return string arrays - common detection list getters
  var stringArrayGetterPrefixes = [
    'get_FridaFiles', 'get_FridaThreads', 'get_InjectDirs', 'get_Injected',
    'get_LibcHookSpots', 'get_GlibThreads', 'get_NativeLibs',
    'get_RootApps', 'get_RootActivities', 'get_RootPaths',
    'get_CheatApps', 'get_CheatActivities', 'get_MetaApps',
    'get_MetaLibs', 'get_StoreInstallers',
    // Obfuscated getters from 513271
    'get_DustLens', 'get_NextNoise', 'get_HintBounds', 'get_GripPair',
    'get_LayerRay', 'get_FadeRows', 'get_FlareFog', 'get_ChunkMargin',
    'get_TrailHalo', 'get_TileThumb', 'get_InnerElbow', 'get_CoolMist',
    'get_ChunkFrame', 'get_EchoThumb', 'get_PageCycle', 'get_RingGap',
    'get_ChunkBar'
  ];

  // NativeCallbacks we need to keep alive
  var pinnedCallbacks = [];

  var retFalse = new NativeCallback(function() { return 0; }, 'int', ['pointer']);
  pinnedCallbacks.push(retFalse);
  var retTrue = new NativeCallback(function() { return 1; }, 'int', ['pointer']);
  pinnedCallbacks.push(retTrue);
  var retZero = new NativeCallback(function() { return 0; }, 'int', ['pointer', 'pointer']);
  pinnedCallbacks.push(retZero);
  var retNull = new NativeCallback(function() { return NULL; }, 'pointer', ['pointer']);
  pinnedCallbacks.push(retNull);
  var retNullArr = new NativeCallback(function() { return NULL; }, 'pointer', ['pointer', 'pointer']);
  pinnedCallbacks.push(retNullArr);
  var noOp1 = new NativeCallback(function() {}, 'void', ['pointer']);
  pinnedCallbacks.push(noOp1);
  var noOp2 = new NativeCallback(function() {}, 'void', ['pointer', 'pointer']);
  pinnedCallbacks.push(noOp2);
  var noOp3 = new NativeCallback(function() {}, 'void', ['pointer', 'pointer', 'pointer']);
  pinnedCallbacks.push(noOp3);
  var retEmptyStr = new NativeCallback(function() { return NULL; }, 'pointer', ['pointer']);
  pinnedCallbacks.push(retEmptyStr);

  var patchCount = 0;
  var classesFound = 0;

  for (var acIdx = 0; acIdx < acClasses.length; acIdx++) {
    var className = acClasses[acIdx];
    var klass = findClass(className);
    if (!klass) continue;
    classesFound++;
    console.log(TAG + ' found: ' + className);

    var methods = getClassMethods(klass);
    for (var mi = 0; mi < methods.length; mi++) {
      var meth = methods[mi];
      if (!meth.name) continue;

      // Check if this is a bool-return method we want to return false
      var shouldRetFalse = false;
      for (var bf = 0; bf < boolFalseMethods.length; bf++) {
        if (meth.name === boolFalseMethods[bf]) { shouldRetFalse = true; break; }
      }
      if (shouldRetFalse) {
        swapMethod(meth.methodInfo, retFalse);
        patchCount++;
        if (patchCount <= 30) console.log(TAG + ' patched ' + className + '.' + meth.name + ' -> false');
        continue;
      }

      // Check if this is a no-op method
      var shouldNoop = false;
      for (var no = 0; no < noopMethods.length; no++) {
        if (meth.name === noopMethods[no]) { shouldNoop = true; break; }
      }
      if (shouldNoop) {
        swapMethod(meth.methodInfo, noOp1);
        patchCount++;
        if (patchCount <= 30) console.log(TAG + ' patched ' + className + '.' + meth.name + ' -> no-op');
        continue;
      }

      // Check for array getter methods (return empty)
      for (var sg = 0; sg < stringArrayGetterPrefixes.length; sg++) {
        if (meth.name === stringArrayGetterPrefixes[sg]) {
          swapMethod(meth.methodInfo, retNull);
          patchCount++;
          if (patchCount <= 30) console.log(TAG + ' patched ' + className + '.' + meth.name + ' -> null');
          break;
        }
      }

      // Catch-all: any method with detection-related keywords
      var lname = meth.name.toLowerCase();
      if (lname.indexOf('frida') !== -1 || lname.indexOf('root') !== -1 ||
          lname.indexOf('inject') !== -1 || lname.indexOf('cheat') !== -1 ||
          lname.indexOf('tamper') !== -1 || lname.indexOf('debug') !== -1 ||
          lname.indexOf('hook') !== -1 || lname.indexOf('detect') !== -1 ||
          lname.indexOf('scan') !== -1 || lname.indexOf('integrity') !== -1) {
        // Skip constructors and common methods
        if (meth.name.indexOf('.ctor') !== -1 || meth.name === 'ToString' ||
            meth.name === 'GetType' || meth.name === 'Equals' ||
            meth.name === 'GetHashCode') continue;
        // Already patched above
        if (shouldRetFalse || shouldNoop) continue;
        swapMethod(meth.methodInfo, retFalse);
        patchCount++;
        if (patchCount <= 30) console.log(TAG + ' patched ' + className + '.' + meth.name + ' -> false (keyword)');
      }
    }
  }

  console.log(TAG + ' anti-cheat: ' + classesFound + ' classes found, ' + patchCount + ' methods patched');

  // ========== PHASE 5: Obfuscated method patching ==========
  // ShiftAuth obfuscated methods (FadeFinger, RefreshBeat, TakeShape)
  var shiftAuth = findClass('ShiftAuth');
  if (shiftAuth) {
    var saMethods = getClassMethods(shiftAuth);
    for (var sa = 0; sa < saMethods.length; sa++) {
      var sam = saMethods[sa];
      if (!sam.name) continue;
      // Patch all ShiftAuth methods except constructors and basic object methods
      if (sam.name.indexOf('.ctor') !== -1 || sam.name === 'ToString' ||
          sam.name === 'GetType' || sam.name === 'Equals' ||
          sam.name === 'GetHashCode' || sam.name === 'Finalize') continue;
      // Make detection methods return empty/false/no-op
      swapMethod(sam.methodInfo, retFalse);
      patchCount++;
    }
    console.log(TAG + ' ShiftAuth fully patched');
  }

  // GillaOfflineReport - patch all async state machine methods
  var offlineReport = findClass('GillaOfflineReport');
  if (offlineReport) {
    var orMethods = getClassMethods(offlineReport);
    for (var or2 = 0; or2 < orMethods.length; or2++) {
      var orm = orMethods[or2];
      if (!orm.name) continue;
      if (orm.name.indexOf('.ctor') !== -1) continue;
      swapMethod(orm.methodInfo, noOp1);
      patchCount++;
    }
    console.log(TAG + ' GillaOfflineReport patched');
  }

  // Re-assert patches periodically
  console.log(TAG + ' starting reassert timer');
  setInterval(function() {
    for (var ri = 0; ri < acClasses.length; ri++) {
      var rk = findClass(acClasses[ri]);
      if (!rk) continue;
      var rms = getClassMethods(rk);
      for (var rm = 0; rm < rms.length; rm++) {
        var rMethod = rms[rm];
        if (!rMethod.name) continue;
        var rl = rMethod.name.toLowerCase();
        if (rl.indexOf('frida') !== -1 || rl.indexOf('root') !== -1 ||
            rl.indexOf('inject') !== -1 || rl.indexOf('detect') !== -1 ||
            rl.indexOf('cheat') !== -1 || rl.indexOf('tamper') !== -1 ||
            rl.indexOf('scan') !== -1) {
          if (rMethod.name.indexOf('.ctor') !== -1) continue;
          var current = rMethod.methodInfo.readPointer();
          if (!current.equals(retFalse) && !current.equals(noOp1) && !current.equals(retNull)) {
            swapMethod(rMethod.methodInfo, retFalse);
          }
        }
      }
    }
  }, 3000);

  console.log(TAG + ' DONE: ' + patchCount + ' total patches applied');
  console.log('[gilla-ondevice] ready=anti-cheat');
}

})();
