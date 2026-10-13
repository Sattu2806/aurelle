"""Cycles materials. Names matter: the web viewer swaps in its own material by name.

metal / metal_satin  -> variant-coloured physical metal
diamond              -> refraction material
pearl, mop           -> iridescent physical
crystal              -> thin transmissive sapphire
leather, enamel      -> plain physical
"""

import bpy

# linear-light F0 colours (the web viewer uses the same values from src/lib/metals.ts)
METALS = {
    "yellow": (0.98, 0.74, 0.40),
    "rose": (0.94, 0.62, 0.52),
    "white": (0.86, 0.86, 0.85),
    "platinum": (0.80, 0.79, 0.77),
}
EDGE_TINT = {
    "yellow": (1.0, 0.86, 0.62),
    "rose": (1.0, 0.80, 0.72),
    "white": (0.95, 0.95, 0.95),
    "platinum": (0.92, 0.92, 0.92),
}


def _new(name):
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m


def _principled(m):
    return m.node_tree.nodes.get("Principled BSDF")


def metal(name="metal", variant="yellow", roughness=0.09):
    m = _new(name)
    p = _principled(m)
    p.inputs["Metallic"].default_value = 1.0
    p.inputs["Roughness"].default_value = roughness
    set_metal(m, variant)
    m["aurelle"] = "metal"
    return m


def set_metal(m, variant):
    p = _principled(m)
    c = METALS[variant]
    p.inputs["Base Color"].default_value = (*c, 1)
    p.inputs["Specular Tint"].default_value = (*EDGE_TINT[variant], 1)
    m.diffuse_color = (*c, 1)


def diamond(name="diamond"):
    """Three glass lobes, one per colour channel, each with its own IOR: real dispersion ("fire")."""
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    m = _new(name)
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    iors = {(1, 0, 0): 2.414, (0, 1, 0): 2.417, (0, 0, 1): 2.421}
    shaders = []
    for col, ior in iors.items():
        g = nt.nodes.new("ShaderNodeBsdfGlass")
        g.inputs["Color"].default_value = (*col, 1)
        g.inputs["IOR"].default_value = ior
        g.inputs["Roughness"].default_value = 0.0
        g.distribution = "SHARP" if "SHARP" in [e.identifier for e in g.bl_rna.properties["distribution"].enum_items] else g.distribution
        shaders.append(g)
    a1 = nt.nodes.new("ShaderNodeAddShader")
    nt.links.new(shaders[0].outputs[0], a1.inputs[0])
    nt.links.new(shaders[1].outputs[0], a1.inputs[1])
    a2 = nt.nodes.new("ShaderNodeAddShader")
    nt.links.new(a1.outputs[0], a2.inputs[0])
    nt.links.new(shaders[2].outputs[0], a2.inputs[1])
    nt.links.new(a2.outputs[0], out.inputs["Surface"])
    m.diffuse_color = (0.9, 0.92, 0.95, 1)
    m["aurelle"] = "diamond"
    return m


def pearl(name="pearl"):
    m = _new(name)
    p = _principled(m)
    p.inputs["Base Color"].default_value = (0.86, 0.82, 0.78, 1)
    p.inputs["Roughness"].default_value = 0.32
    p.inputs["Subsurface Weight"].default_value = 0.25
    p.inputs["Subsurface Radius"].default_value = (0.6, 0.5, 0.45)
    p.inputs["Subsurface Scale"].default_value = 0.4
    p.inputs["Coat Weight"].default_value = 1.0
    p.inputs["Coat Roughness"].default_value = 0.06
    p.inputs["Sheen Weight"].default_value = 0.2
    p.inputs["Sheen Tint"].default_value = (1.0, 0.9, 0.95, 1)
    p.inputs["Thin Film Thickness"].default_value = 520
    p.inputs["Thin Film IOR"].default_value = 1.45
    m.diffuse_color = (0.86, 0.82, 0.78, 1)
    m["aurelle"] = "pearl"
    return m


def mop(name="mop"):
    """Mother-of-pearl: white nacre with thin-film colour drifting in soft bands."""
    m = _new(name)
    nt = m.node_tree
    p = _principled(m)
    p.inputs["Base Color"].default_value = (0.9, 0.88, 0.86, 1)
    p.inputs["Roughness"].default_value = 0.22
    p.inputs["Coat Weight"].default_value = 0.6
    p.inputs["Coat Roughness"].default_value = 0.04
    p.inputs["Thin Film IOR"].default_value = 1.5
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 0.35
    noise.inputs["Detail"].default_value = 6
    noise.inputs["Distortion"].default_value = 1.4
    ramp = nt.nodes.new("ShaderNodeMapRange")
    ramp.inputs["From Min"].default_value = 0.3
    ramp.inputs["From Max"].default_value = 0.7
    ramp.inputs["To Min"].default_value = 260
    ramp.inputs["To Max"].default_value = 680
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Value"])
    nt.links.new(ramp.outputs["Result"], p.inputs["Thin Film Thickness"])
    m.diffuse_color = (0.9, 0.88, 0.86, 1)
    m["aurelle"] = "mop"
    return m


def crystal(name="crystal"):
    """Sapphire crystal with an AR coat: reflections only, light passes straight through (no glass shadow)."""
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    m = _new(name)
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    gl = nt.nodes.new("ShaderNodeBsdfGlossy")
    gl.inputs["Roughness"].default_value = 0.0
    fr = nt.nodes.new("ShaderNodeFresnel")
    fr.inputs["IOR"].default_value = 1.45
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(fr.outputs[0], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(gl.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    m.diffuse_color = (0.95, 0.97, 1, 0.2)
    m["aurelle"] = "crystal"
    return m


def leather(name="leather", color=(0.16, 0.035, 0.04)):
    """Alligator-ish leather: glossy scales from a Voronoi bump."""
    m = _new(name)
    nt = m.node_tree
    p = _principled(m)
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = 0.38
    p.inputs["Coat Weight"].default_value = 0.35
    p.inputs["Coat Roughness"].default_value = 0.2
    tc = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = 0.55
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.2
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
    nt.links.new(vor.outputs["Distance"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], p.inputs["Normal"])
    m.diffuse_color = (*color, 1)
    m["aurelle"] = "leather"
    return m


def enamel(name="enamel", color=(0.02, 0.02, 0.025)):
    m = _new(name)
    p = _principled(m)
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = 0.15
    p.inputs["Coat Weight"].default_value = 1.0
    m.diffuse_color = (*color, 1)
    m["aurelle"] = "enamel"
    return m


# ---------------------------------------------------------------- studio & props (render-only)


def diffuse(name, color, roughness=0.6):
    m = _new(name)
    p = _principled(m)
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = roughness
    m.diffuse_color = (*color, 1)
    return m


def velvet(name, color):
    m = _new(name)
    p = _principled(m)
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = 0.9
    p.inputs["Sheen Weight"].default_value = 1.0
    p.inputs["Sheen Roughness"].default_value = 0.35
    p.inputs["Sheen Tint"].default_value = (1.0, 0.95, 0.9, 1)
    m.diffuse_color = (*color, 1)
    return m


def stone(name="travertine", color=(0.62, 0.55, 0.47)):
    """Honed travertine: warm base, soft veining and pits."""
    m = _new(name)
    nt = m.node_tree
    p = _principled(m)
    p.inputs["Roughness"].default_value = 0.55
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1.0, 1.0, 6.0)
    wave = nt.nodes.new("ShaderNodeTexNoise")
    wave.inputs["Scale"].default_value = 0.08
    wave.inputs["Detail"].default_value = 9
    wave.inputs["Distortion"].default_value = 0.6
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = (color[0] * 0.86, color[1] * 0.84, color[2] * 0.8, 1)
    ramp.color_ramp.elements[1].position = 0.7
    ramp.color_ramp.elements[1].color = (min(1, color[0] * 1.12), min(1, color[1] * 1.12), min(1, color[2] * 1.1), 1)
    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], wave.inputs["Vector"])
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], p.inputs["Base Color"])
    pits = nt.nodes.new("ShaderNodeTexVoronoi")
    pits.inputs["Scale"].default_value = 0.9
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    nt.links.new(tc.outputs["Object"], pits.inputs["Vector"])
    nt.links.new(pits.outputs["Distance"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], p.inputs["Normal"])
    m.diffuse_color = (*color, 1)
    return m


def emission(name, strength=1.0, color=(1, 1, 1)):
    m = _new(name)
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    e = nt.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = (*color, 1)
    e.inputs["Strength"].default_value = strength
    nt.links.new(e.outputs[0], out.inputs["Surface"])
    return m
