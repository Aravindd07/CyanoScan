import cv2
import numpy as np
import random
import os

def generate_test_videos():
    width, height = 640, 640
    fps = 30
    
    # Initialize video writers
    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    out_before = cv2.VideoWriter('test_before_pulse.mp4', fourcc, fps, (width, height))
    out_after = cv2.VideoWriter('test_after_pulse.mp4', fourcc, fps, (width, height))
    
    # Create particles (x, y, dx, dy, radius, is_cyano)
    particles = []
    for _ in range(15):
        particles.append([
            random.randint(50, width-50), random.randint(50, height-50), # x, y
            random.uniform(-1, 1), random.uniform(-1, 1), # dx, dy
            random.randint(5, 12), random.choice([True, False]) # radius, is_cyano
        ])

    print("Generating 5-second Before video...")
    for frame_idx in range(5 * fps):
        frame = np.ones((height, width, 3), dtype=np.uint8) * 30 # Dark background
        
        for p in particles:
            # Gentle drifting
            p[0] = (p[0] + p[2]) % width
            p[1] = (p[1] + p[3]) % height
            
            color = (50, 220, 100) if p[5] else (100, 150, 180)
            cv2.circle(frame, (int(p[0]), int(p[1])), p[4], color, -1)
            
        out_before.write(frame)

    print("Generating 10-second After video (Gas vesicle collapse)...")
    for frame_idx in range(10 * fps):
        frame = np.ones((height, width, 3), dtype=np.uint8) * 30
        
        for p in particles:
            if p[5]: # If Cyano: sinks and darkens
                p[1] = min(height + 20, p[1] + 3) # Sink fast
                color = (20, 88, 40) # Drastic brightness drop
            else: # If dirt: keeps drifting normally
                p[0] = (p[0] + p[2]) % width
                p[1] = (p[1] + p[3]) % height
                color = (100, 150, 180)
                
            cv2.circle(frame, (int(p[0]), int(p[1])), p[4], color, -1)
            
        out_after.write(frame)

    out_before.release()
    out_after.release()
    print("Saved test_before_pulse.mp4 and test_after_pulse.mp4 to your current folder.")

if __name__ == "__main__":
    generate_test_videos()