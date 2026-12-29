# ML Kit starts its parts by name, through their empty constructors. The release build's
# shrinker sees no one calling those and would remove them.
-keep class * implements com.google.firebase.components.ComponentRegistrar { <init>(); }
